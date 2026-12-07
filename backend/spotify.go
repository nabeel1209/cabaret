package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/KabirSinghBhatia/BitChord/backend/config"
)

const spotifyEmbedMaxBytes = 2 << 20

var (
	spotifyID              = regexp.MustCompile(`^[A-Za-z0-9]{22}$`)
	spotifyEmbedData       = regexp.MustCompile(`(?is)<script\b[^>]*\sid=["']__NEXT_DATA__["'][^>]*>(.*?)</script>`)
	spotifyPlaylistLimiter = newIPRateLimiter(time.Minute, 12, config.RateLimitMaxEntries)
	spotifyEmbedClient     = &http.Client{
		Timeout:       12 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
	}
)

type publicSpotifyTrack struct {
	ID         string  `json:"id"`
	Title      string  `json:"title"`
	Artist     string  `json:"artist"`
	DurationMs float64 `json:"durationMs"`
	Album      *string `json:"album"`
	ImageURL   *string `json:"imageUrl"`
}

type publicSpotifyPlaylist struct {
	Name           string               `json:"name"`
	Tracks         []publicSpotifyTrack `json:"tracks"`
	MayBeTruncated bool                 `json:"mayBeTruncated"`
}

type spotifyEmbedPlaylist struct {
	Name      string `json:"name"`
	Title     string `json:"title"`
	TrackList []struct {
		URI      string  `json:"uri"`
		Title    string  `json:"title"`
		Subtitle string  `json:"subtitle"`
		Duration float64 `json:"duration"`
	} `json:"trackList"`
}

func parseSpotifyEmbed(page []byte) (publicSpotifyPlaylist, error) {
	var data struct {
		Props struct {
			PageProps struct {
				Entity *spotifyEmbedPlaylist
				State  struct {
					Data struct{ Entity *spotifyEmbedPlaylist }
				}
			}
		}
	}
	match := spotifyEmbedData.FindSubmatch(page)
	if match == nil || json.Unmarshal(match[1], &data) != nil {
		return publicSpotifyPlaylist{}, errors.New("Spotify embed data unavailable")
	}
	props := data.Props.PageProps
	playlist := props.State.Data.Entity
	if playlist == nil {
		playlist = props.Entity
	}
	if playlist == nil || playlist.TrackList == nil {
		return publicSpotifyPlaylist{}, errors.New("Spotify embed playlist unavailable")
	}

	result := publicSpotifyPlaylist{
		Name:           strings.TrimSpace(playlist.Name),
		Tracks:         make([]publicSpotifyTrack, 0, len(playlist.TrackList)),
		MayBeTruncated: len(playlist.TrackList) >= 100,
	}
	if result.Name == "" {
		result.Name = strings.TrimSpace(playlist.Title)
	}
	if result.Name == "" {
		result.Name = "Imported Spotify Playlist"
	}
	for _, track := range playlist.TrackList {
		id, isTrack := strings.CutPrefix(track.URI, "spotify:track:")
		title := strings.TrimSpace(track.Title)
		if isTrack && spotifyID.MatchString(id) && title != "" {
			result.Tracks = append(result.Tracks, publicSpotifyTrack{
				ID: id, Title: title, Artist: strings.TrimSpace(track.Subtitle), DurationMs: max(0, track.Duration),
			})
		}
	}
	return result, nil
}

func handlePublicSpotifyPlaylist(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !spotifyID.MatchString(id) {
		jsonError(w, http.StatusBadRequest, "invalid_playlist", "Invalid Spotify playlist ID.")
		return
	}
	if !spotifyPlaylistLimiter.Allow(clientIP(r)) {
		jsonError(w, http.StatusTooManyRequests, "rate_limit", "Too many playlist requests. Try again in a minute.")
		return
	}

	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, "https://open.spotify.com/embed/playlist/"+id, nil)
	if err != nil {
		jsonError(w, http.StatusBadGateway, "spotify_unavailable", "Could not reach Spotify. Try again later.")
		return
	}
	resp, err := spotifyEmbedClient.Do(req)
	if err != nil {
		jsonError(w, http.StatusBadGateway, "spotify_unavailable", "Could not reach Spotify. Try again later.")
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusUnauthorized {
		jsonError(w, http.StatusNotFound, "playlist_unavailable", "Could not read this Spotify playlist. Make sure it is public.")
		return
	}
	if resp.StatusCode != http.StatusOK {
		jsonError(w, http.StatusBadGateway, "spotify_unavailable", "Could not reach Spotify. Try again later.")
		return
	}
	page, err := io.ReadAll(io.LimitReader(resp.Body, spotifyEmbedMaxBytes+1))
	if err != nil || len(page) > spotifyEmbedMaxBytes {
		jsonError(w, http.StatusBadGateway, "spotify_unavailable", "Could not read Spotify’s response. Try again later.")
		return
	}
	playlist, err := parseSpotifyEmbed(page)
	if err != nil {
		jsonError(w, http.StatusNotFound, "playlist_unavailable", "Could not read this Spotify playlist. Make sure it is public.")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	jsonResponse(w, http.StatusOK, playlist)
}
