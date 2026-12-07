package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/KabirSinghBhatia/BitChord/backend/protocol"
	"github.com/gorilla/websocket"
)

func TestListenTogetherSongRequests(t *testing.T) {
	server := setupTestServer()
	t.Cleanup(server.Close)
	join := func(path, name string, status int) (code, token string) {
		t.Helper()
		body, err := json.Marshal(protocol.JoinRequest{UserId: name, DeviceId: name, DisplayName: name})
		if err != nil {
			t.Fatal(err)
		}
		response, err := http.Post(server.URL+path, "application/json", bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		if response.StatusCode != status {
			t.Fatalf("%s returned %d, want %d", path, response.StatusCode, status)
		}
		var membership struct{ Code, Token string }
		if err := json.NewDecoder(response.Body).Decode(&membership); err != nil {
			t.Fatal(err)
		}
		return membership.Code, membership.Token
	}
	code, hostToken := join("/api/parties", "Host", http.StatusCreated)
	_, guestToken := join("/api/parties/"+code+"/join", "Guest", http.StatusOK)
	connect := func(token string) *websocket.Conn {
		t.Helper()
		headers := http.Header{"Authorization": {"Bearer " + token}}
		ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/ws/parties/"+code, headers)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = ws.Close() })
		return ws
	}
	host, guest := connect(hostToken), connect(guestToken)
	read := func(ws *websocket.Conn, kind string, accept func(map[string]any) bool) map[string]any {
		t.Helper()
		_ = ws.SetReadDeadline(time.Now().Add(2 * time.Second))
		for {
			var frame map[string]any
			if err := ws.ReadJSON(&frame); err != nil {
				t.Fatalf("waiting for %s: %v", kind, err)
			}
			if frame["type"] == kind && (accept == nil || accept(frame)) {
				return frame
			}
		}
	}
	send := func(ws *websocket.Conn, action string, fields map[string]any) {
		t.Helper()
		frame := map[string]any{"type": protocol.FrameControl, "action": action}
		for key, value := range fields {
			frame[key] = value
		}
		if err := ws.WriteJSON(frame); err != nil {
			t.Fatal(err)
		}
	}
	if read(host, protocol.FrameWelcome, nil)["supportsSongRequests"] != true {
		t.Fatal("server did not advertise song requests")
	}
	guestId := read(guest, protocol.FrameWelcome, nil)["you"].(map[string]any)["memberId"]
	track := map[string]any{"videoId": "request-song", "title": "A request", "fromAutoplay": true,
		"addedBy": map[string]any{"displayName": "Spoofed"}}
	send(guest, protocol.ActionRequestSong, map[string]any{"track": track})
	if got := read(guest, protocol.FrameError, nil)["error"]; got != "requests_unavailable" {
		t.Fatalf("unlocked request: %v", got)
	}
	send(host, protocol.ActionSetHostOnlyControl, map[string]any{"enabled": true})
	read(guest, protocol.FrameMembers, func(f map[string]any) bool { return f["hostOnlyControl"] == true })
	send(guest, protocol.ActionRequestSong, map[string]any{"track": track})
	withRequest := func(f map[string]any) bool { return len(f["songRequests"].([]any)) == 1 }
	pending := read(host, protocol.FrameMembers, withRequest)["songRequests"].([]any)[0].(map[string]any)
	id := pending["id"]
	if pending["requestedBy"].(map[string]any)["memberId"] != guestId {
		t.Fatalf("request attribution: %v", pending)
	}
	if err := host.WriteJSON(map[string]any{"type": protocol.FrameSyncQueue}); err != nil {
		t.Fatal(err)
	}
	if queue := read(host, protocol.FrameQueue, nil)["queue"].(map[string]any); len(queue["items"].([]any)) != 0 {
		t.Fatalf("a pending request changed the queue: %v", queue)
	}
	send(guest, protocol.ActionApproveSongRequest, map[string]any{"requestId": id})
	if got := read(guest, protocol.FrameError, nil)["error"]; got != "host_only" {
		t.Fatalf("guest approval: %v", got)
	}
	guest = connect(guestToken)
	if snapshot := read(guest, protocol.FrameWelcome, nil)["party"].(map[string]any); !withRequest(snapshot) {
		t.Fatalf("the pending request did not survive reconnect: %v", snapshot)
	}
	send(host, protocol.ActionApproveSongRequest, map[string]any{"requestId": id})
	added := read(host, protocol.FrameQueue, nil)["queue"].(map[string]any)["items"].([]any)[0].(map[string]any)
	if added["videoId"] != track["videoId"] || added["fromAutoplay"] != false ||
		added["addedBy"].(map[string]any)["memberId"] != guestId {
		t.Fatalf("approved queue entry: %v", added)
	}
	if result := read(guest, protocol.FrameSongRequestResult, nil); result["approved"] != true {
		t.Fatalf("approval result: %v", result)
	}
	send(guest, protocol.ActionRequestSong, map[string]any{"track": track})
	// Ignore the members frame from the reconnect, which still has the old ID.
	second := read(host, protocol.FrameMembers, func(f map[string]any) bool {
		return withRequest(f) && f["songRequests"].([]any)[0].(map[string]any)["id"] != id
	})["songRequests"].([]any)[0].(map[string]any)
	send(host, protocol.ActionDismissSongRequest, map[string]any{"requestId": second["id"]})
	if result := read(guest, protocol.FrameSongRequestResult, nil); result["approved"] != false {
		t.Fatalf("dismissal result: %v", result)
	}
	if err := host.WriteJSON(map[string]any{"type": protocol.FrameSyncQueue}); err != nil {
		t.Fatal(err)
	}
	if queue := read(host, protocol.FrameQueue, nil)["queue"].(map[string]any); len(queue["items"].([]any)) != 1 || queue["index"] != float64(-1) {
		t.Fatalf("review changed playback or queued a dismissed track: %v", queue)
	}
}
