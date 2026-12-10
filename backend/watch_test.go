package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"github.com/KabirSinghBhatia/BitChord/backend/config"
	"github.com/KabirSinghBhatia/BitChord/backend/party"
)

func TestWatchHostTransferAfterDisconnectGrace(t *testing.T) {
	rooms := party.NewPartyStore()
	room, err := rooms.CreateWatch(1, "Host")
	if err != nil {
		t.Fatal(err)
	}
	host := room.Host()
	watchJoin := func(name string, connected bool) *party.Member {
		t.Helper()
		member, err := room.JoinWatch(name)
		if err != nil {
			t.Fatal(err)
		}
		room.MarkConnected(member, connected)
		return member
	}
	watchJoin("Away", false)
	first := watchJoin("First connected", true)
	second := watchJoin("Second connected", true)
	second.JoinedAtMs = first.JoinedAtMs + 1
	rooms.Sweep(host.LastSeenMs + config.DisconnectGraceMs)
	if room.Host() != host {
		t.Fatal("the host lost control before their reconnect grace elapsed")
	}
	rooms.Sweep(host.LastSeenMs + config.DisconnectGraceMs + 1)
	if room.Host() != first {
		t.Fatal("the oldest connected guest did not inherit the room")
	}
}

func TestWatchRoomFlow(t *testing.T) {
	server := setupTestServer()
	defer server.Close()

	type membership struct {
		Code  string `json:"code"`
		Token string `json:"token"`
		You   struct {
			MemberID string `json:"memberId"`
			IsHost   bool   `json:"isHost"`
		}
	}
	var host, guest membership
	request := func(method, path, body, token string, status int, output any) {
		t.Helper()
		req, err := http.NewRequest(method, server.URL+path, bytes.NewBufferString(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		response, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		if response.StatusCode != status {
			t.Fatalf("%s %s: got %d, want %d", method, path, response.StatusCode, status)
		}
		if output != nil {
			if err := json.NewDecoder(response.Body).Decode(output); err != nil {
				t.Fatal(err)
			}
		}
	}

	request("POST", "/api/watch-parties", `{"displayName":"Rani"}`, "", 201, &host)
	defer store.Drop(host.Code)
	if !host.You.IsHost || host.Token == "" {
		t.Fatal("watch creator did not get a host seat")
	}
	path := "/api/watch-parties/" + host.Code
	request("GET", path, "", "", 401, nil)
	request("POST", path+"/join", `{"displayName":" "}`, "", 422, nil)
	request("POST", path+"/join", `{"displayName":"Jo"}`, "", 200, &guest)
	request("GET", "/api/parties/"+host.Code, "", host.Token, 404, nil)
	request("GET", "/invite/"+host.Code, "", "", 404, nil)
	if guest.You.IsHost || guest.Token == host.Token {
		t.Fatal("a guest received the host's role or token")
	}
	listen, err := store.Create()
	if err != nil {
		t.Fatal(err)
	}
	defer store.Drop(listen.Code)
	request("POST", "/api/watch-parties/"+listen.Code+"/join", `{"displayName":"Jo"}`, "", 404, nil)

	connect := func(token string) *websocket.Conn {
		t.Helper()
		dialer := websocket.Dialer{Subprotocols: []string{"bitchord.v1", "bitchord.token." + token}}
		conn, _, err := dialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/ws/watch-parties/"+host.Code, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = conn.Close() })
		return conn
	}
	type frame struct {
		Type     string              `json:"type"`
		Error    string              `json:"error"`
		Playback party.WatchPlayback `json:"playback"`
		Members  []struct {
			MemberID string `json:"memberId"`
			IsHost   bool   `json:"isHost"`
		}
		Party struct{ Playback party.WatchPlayback }
	}
	read := func(socket *websocket.Conn, kind string) frame {
		t.Helper()
		_ = socket.SetReadDeadline(time.Now().Add(3 * time.Second))
		for {
			var result frame
			if err := socket.ReadJSON(&result); err != nil {
				t.Fatalf("waiting for %s: %v", kind, err)
			}
			if result.Type == kind {
				return result
			}
		}
	}
	control := func(socket *websocket.Conn, action string, seq int, extras map[string]any) {
		t.Helper()
		data := map[string]any{"type": "control", "action": action, "ifPlaybackSeq": seq}
		for key, value := range extras {
			data[key] = value
		}
		if err := socket.WriteJSON(data); err != nil {
			t.Fatal(err)
		}
	}

	hostSocket := connect(host.Token)
	read(hostSocket, "welcome")
	guestSocket := connect(guest.Token)
	read(guestSocket, "welcome")
	control(guestSocket, "setVideo", 0, map[string]any{"videoId": "M7lc1UVf-VE"})
	if got := read(guestSocket, "error").Error; got != "host_only" {
		t.Fatalf("guest control got %s", got)
	}
	control(hostSocket, "setVideo", 0, map[string]any{"videoId": "https://example.org"})
	if got := read(hostSocket, "error").Error; got != "bad_video" {
		t.Fatalf("invalid video got %s", got)
	}
	control(hostSocket, "setVideo", 0, map[string]any{"videoId": "M7lc1UVf-VE"})
	if got := read(guestSocket, "state").Playback; got.VideoID == nil || *got.VideoID != "M7lc1UVf-VE" || got.Status != "paused" || got.Seq != 1 {
		t.Fatalf("guest didn't get the cued video: %+v", got)
	}
	control(hostSocket, "play", 1, nil)
	if got := read(guestSocket, "state").Playback; got.Status != "playing" || got.Seq != 2 {
		t.Fatalf("guest didn't get play: %+v", got)
	}
	control(hostSocket, "pause", 1, nil)
	if got := read(hostSocket, "error").Error; got != "stale_playback" {
		t.Fatalf("stale control got %s", got)
	}
	control(hostSocket, "seek", 2, map[string]any{"positionMs": 5.5})
	if got := read(hostSocket, "error").Error; got != "bad_position" {
		t.Fatalf("invalid seek got %s", got)
	}
	control(hostSocket, "seek", 2, map[string]any{"positionMs": 40_000})
	if got := read(guestSocket, "state").Playback; got.PositionMs != 40_000 || got.Seq != 3 {
		t.Fatalf("guest didn't get seek: %+v", got)
	}
	oldGuestSocket := guestSocket
	guestSocket = connect(guest.Token)
	if got := read(guestSocket, "welcome").Party.Playback; got.PositionMs != 40_000 || got.Seq != 3 {
		t.Fatalf("reconnect didn't restore the latest position: %+v", got)
	}
	_ = oldGuestSocket.SetReadDeadline(time.Now().Add(3 * time.Second))
	for {
		if _, _, err := oldGuestSocket.ReadMessage(); err != nil {
			if !websocket.IsCloseError(err, watchReplacedCloseCode) {
				t.Fatalf("replaced watch socket closed without the replacement code: %v", err)
			}
			break
		}
	}
	request("POST", path+"/leave", "", host.Token, 200, nil)
	for {
		members := read(guestSocket, "members").Members
		if len(members) == 1 {
			if members[0].MemberID != guest.You.MemberID || !members[0].IsHost {
				t.Fatal("remaining guest did not inherit the host role")
			}
			break
		}
	}
	control(guestSocket, "finish", 3, map[string]any{"positionMs": 50_000})
	if got := read(guestSocket, "state").Playback; got.Status != "ended" || got.Seq != 4 {
		t.Fatalf("new host couldn't finish playback: %+v", got)
	}
	control(guestSocket, "play", 4, nil)
	if got := read(guestSocket, "state").Playback; got.Status != "playing" || got.PositionMs != 0 {
		t.Fatalf("replay didn't restart the video: %+v", got)
	}
}
