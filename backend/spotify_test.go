package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type spotifyTestTransport func(*http.Request) (*http.Response, error)

func (f spotifyTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestPublicSpotifyPlaylist(t *testing.T) {
	const id = "37i9dQZF1DXcBWIGoYBM5M"
	const song = `{"uri":"spotify:track:0000000000000000000001","title":" Song ","subtitle":" Artist ","duration":180000}`
	const episode = `{"uri":"spotify:episode:0000000000000000000001","title":"Episode"}`
	embed := `<script type="application/json" id="__NEXT_DATA__">{"props":{"pageProps":{"state":{"data":{"entity":{"name":" Mix ","trackList":[` +
		song + strings.Repeat(","+episode, 98) + "," + song + `]}}}}}}</script>`

	client := spotifyEmbedClient
	t.Cleanup(func() { spotifyEmbedClient = client })
	var requests int
	spotifyEmbedClient = &http.Client{Transport: spotifyTestTransport(func(r *http.Request) (*http.Response, error) {
		requests++
		if r.URL.String() != "https://open.spotify.com/embed/playlist/"+id || r.Header.Get("Cookie") != "" || r.Header.Get("Authorization") != "" {
			t.Fatalf("Unexpected upstream request: %s", r.URL)
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(embed))}, nil
	})}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/spotify/playlists/{id}", handlePublicSpotifyPlaylist)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/spotify/playlists/"+id, nil)
	req.Header.Set("Cookie", "session=browser")
	mux.ServeHTTP(rec, req)

	var playlist publicSpotifyPlaylist
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &playlist) != nil {
		t.Fatalf("Expected playlist JSON, got %d %s", rec.Code, rec.Body.String())
	}
	expected := publicSpotifyTrack{ID: "0000000000000000000001", Title: "Song", Artist: "Artist", DurationMs: 180000}
	if playlist.Name != "Mix" || !playlist.MayBeTruncated || len(playlist.Tracks) != 2 || playlist.Tracks[0] != expected || playlist.Tracks[1] != expected {
		t.Fatalf("Unexpected playlist: %+v", playlist)
	}

	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/spotify/playlists/example.org", nil))
	if rec.Code != http.StatusBadRequest || requests != 1 {
		t.Fatalf("Expected an invalid ID to be rejected before fetching, got %d after %d requests", rec.Code, requests)
	}
}
