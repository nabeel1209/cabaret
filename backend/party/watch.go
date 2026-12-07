package party

import (
	"net/http"
	"regexp"

	"github.com/KabirSinghBhatia/BitChord/backend/config"
)

const (
	WatchPaused  = "paused"
	WatchPlaying = "playing"
	WatchEnded   = "ended"
)

var youtubeVideoID = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

type WatchPlayback struct {
	VideoID    *string `json:"videoId"`
	Status     string  `json:"status"`
	PositionMs int64   `json:"positionMs"`
	AnchorMs   int64   `json:"anchorMs"`
	Seq        int64   `json:"seq"`
}

func (p *Party) JoinWatch(displayName string) (*Member, error) {
	id := randomToken(24)
	return p.Join(id, id, displayName, nil)
}

func (p *Party) nextWatchHost() *Member {
	var next *Member
	for _, member := range p.Members {
		if next == nil || (member.Connected && !next.Connected) ||
			(member.Connected == next.Connected && (member.JoinedAtMs < next.JoinedAtMs ||
				(member.JoinedAtMs == next.JoinedAtMs && member.MemberId < next.MemberId))) {
			next = member
		}
	}
	return next
}

func (p *WatchPlayback) positionAt(now int64) int64 {
	if p.Status == WatchPlaying {
		return p.PositionMs + max(0, now-p.AnchorMs)
	}
	return p.PositionMs
}

// Control runs under the party lock. Every accepted command advances the sequence.
func (p *WatchPlayback) Control(member *Member, now int64, action string, seq int64, videoID string, positionMs *int64) *PartyError {
	if !member.IsHost {
		return NewPartyError(http.StatusForbidden, "host_only", "Only the host can control the room video.")
	}
	if seq != p.Seq {
		return NewPartyError(http.StatusConflict, "stale_playback", "The room playback changed. Try again.")
	}
	switch action {
	case "setVideo":
		if !youtubeVideoID.MatchString(videoID) {
			return NewPartyError(http.StatusUnprocessableEntity, "bad_video", "Enter a valid YouTube video link.")
		}
	case "play", "pause", "seek", "finish":
		if p.VideoID == nil {
			return NewPartyError(http.StatusConflict, "no_video", "Add a video first.")
		}
	default:
		return NewPartyError(http.StatusUnprocessableEntity, "bad_action", "Unknown video control.")
	}
	if (action == "seek" || action == "finish") && (positionMs == nil || *positionMs < 0) {
		return NewPartyError(http.StatusUnprocessableEntity, "bad_position", "A valid video position is required.")
	}

	p.PositionMs = p.positionAt(now)
	p.AnchorMs = now
	switch action {
	case "setVideo":
		p.VideoID, p.PositionMs, p.Status = &videoID, 0, WatchPaused
	case "play":
		if p.Status == WatchEnded {
			p.PositionMs = 0
		}
		p.Status = WatchPlaying
	case "pause":
		if p.Status != WatchEnded {
			p.Status = WatchPaused
		}
	case "seek":
		p.PositionMs = *positionMs
		if p.Status == WatchEnded {
			p.Status = WatchPaused
		}
	case "finish":
		p.PositionMs, p.Status = *positionMs, WatchEnded
	}
	if p.Status == WatchPlaying {
		p.AnchorMs += int64(max(0, config.PlayLeadMs))
	}
	p.Seq++
	return nil
}
