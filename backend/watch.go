package main

import (
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/KabirSinghBhatia/BitChord/backend/clock"
	"github.com/KabirSinghBhatia/BitChord/backend/config"
	"github.com/KabirSinghBhatia/BitChord/backend/hub"
	"github.com/KabirSinghBhatia/BitChord/backend/party"
	"github.com/KabirSinghBhatia/BitChord/backend/protocol"
)

const watchReplacedCloseCode = 4001

var watchJoinLimiter = newIPRateLimiter(time.Minute, 30, config.RateLimitMaxEntries)

func registerWatchRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/watch-parties", handleCreateWatch)
	mux.HandleFunc("POST /api/watch-parties/{code}/join", handleJoinWatch)
	mux.HandleFunc("GET /api/watch-parties/{code}", func(w http.ResponseWriter, r *http.Request) { handleGetRoom(w, r, true) })
	mux.HandleFunc("POST /api/watch-parties/{code}/leave", func(w http.ResponseWriter, r *http.Request) { handleLeaveRoom(w, r, true) })
	mux.HandleFunc("GET /ws/watch-parties/{code}", func(w http.ResponseWriter, r *http.Request) { handleRoomSocket(w, r, true) })
}

func roomOfType(code string, watch bool) (*party.Party, error) {
	p, err := store.Get(code)
	if err == nil && (p.Watch != nil) != watch {
		return nil, party.NewPartyError(http.StatusNotFound, "no_such_party", "No room with that code.")
	}
	return p, err
}

func watchDisplayName(w http.ResponseWriter, r *http.Request) string {
	var body struct {
		DisplayName string `json:"displayName"`
	}
	if !decodeJSONBody(w, r, &body) {
		return ""
	}
	name := strings.TrimSpace(body.DisplayName)
	if name == "" || len(name) > 80 {
		jsonError(w, http.StatusUnprocessableEntity, "validation_error", "Enter a display name from 1 to 80 bytes.")
		return ""
	}
	return name
}

func writeWatchMembership(w http.ResponseWriter, status int, p *party.Party, member *party.Member) {
	jsonResponse(w, status, map[string]interface{}{
		"code": p.Code, "token": member.Token, "you": member.ToWire(), "party": p.ToWire(),
	})
}

func watchRequestError(w http.ResponseWriter, err error) {
	if known, ok := err.(*party.PartyError); ok {
		jsonError(w, known.Status, known.Code, known.Message)
		return
	}
	jsonError(w, http.StatusInternalServerError, "server_error", "Couldn’t open the watch room.")
}

func handleCreateWatch(w http.ResponseWriter, r *http.Request) {
	if !createLimiter.Allow(clientIP(r)) {
		jsonError(w, http.StatusTooManyRequests, "create_rate_limited", "You’re creating rooms too quickly. Try again shortly.")
		return
	}
	name := watchDisplayName(w, r)
	if name == "" {
		return
	}
	p, err := store.CreateWatch(config.MaxParties, name)
	if err != nil {
		watchRequestError(w, err)
		return
	}
	p.Lock()
	defer p.Unlock()
	writeWatchMembership(w, http.StatusCreated, p, p.Host())
}

func handleJoinWatch(w http.ResponseWriter, r *http.Request) {
	if !watchJoinLimiter.Allow(clientIP(r)) {
		jsonError(w, http.StatusTooManyRequests, "join_rate_limited", "Too many attempts to join. Try again shortly.")
		return
	}
	name := watchDisplayName(w, r)
	if name == "" {
		return
	}
	p, err := roomOfType(r.PathValue("code"), true)
	if err != nil {
		watchRequestError(w, err)
		return
	}
	p.Lock()
	defer p.Unlock()
	if p.IsExpired(clock.NowMs()) {
		jsonError(w, http.StatusNotFound, "no_such_party", "This watch room has closed.")
		return
	}
	member, err := p.JoinWatch(name)
	if err != nil {
		watchRequestError(w, err)
		return
	}
	writeWatchMembership(w, http.StatusOK, p, member)
}

func watchInteger(value interface{}) *int64 {
	number, ok := value.(float64)
	if !ok || number < 0 || number > 1<<53-1 || math.Trunc(number) != number {
		return nil
	}
	integer := int64(number)
	return &integer
}

func handleWatchControl(p *party.Party, member *party.Member, sc *hub.SafeConn, frame map[string]interface{}) {
	action, _ := frame["action"].(string)
	videoID, _ := frame["videoId"].(string)
	seq := watchInteger(frame["ifPlaybackSeq"])
	expected := int64(-1)
	if seq != nil {
		expected = *seq
	}
	if err := p.Watch.Control(member, clock.NowMs(), action, expected, videoID, watchInteger(frame["positionMs"])); err != nil {
		_ = sc.WriteJSON(map[string]interface{}{"type": protocol.FrameError, "error": err.Code, "message": err.Message})
		if err.Code == "stale_playback" {
			_ = sc.WriteJSON(stateFrame(p))
		}
		return
	}
	p.Touch()
	hubInst.Broadcast(p.Code, stateFrame(p), "")
}
