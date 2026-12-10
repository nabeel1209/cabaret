package party

import (
	"fmt"
	"slices"
	"strings"

	"github.com/KabirSinghBhatia/BitChord/backend/config"
)

const maxRequestsPerGuest = 5

type SongRequest struct {
	Id          int               `json:"id"`
	Track       Track             `json:"track"`
	RequestedBy *QueueContributor `json:"requestedBy"`
}

// SongRequests returns a snapshot safe to encode after releasing the room lock.
func (p *Party) SongRequests() []SongRequest {
	return append(make([]SongRequest, 0, len(p.songRequests)), p.songRequests...)
}

// RequestSong and ResolveSongRequest run under the room lock, like queue edits.
func (p *Party) RequestSong(member *Member, track *Track) *PartyError {
	if p.MayControl(member) {
		return NewPartyError(403, "requests_unavailable", "Guests can request songs when the host controls the music.")
	}
	if track == nil || strings.TrimSpace(track.VideoId) == "" {
		return NewPartyError(422, "invalid_track", "Choose a song to request.")
	}
	count := 0
	for _, request := range p.songRequests {
		if request.RequestedBy.MemberId == member.MemberId {
			if request.Track.VideoId == track.VideoId {
				return nil
			}
			count++
		}
	}
	if count >= maxRequestsPerGuest {
		return NewPartyError(409, "too_many_requests", fmt.Sprintf("You can have up to %d pending song requests.", maxRequestsPerGuest))
	}
	if len(p.songRequests) >= config.MaxUpcomingQueue {
		return NewPartyError(409, "requests_full", "The party has too many pending song requests. Try again after the host reviews them.")
	}
	clean := *track
	clean.FromAutoplay = false
	clean.QueueEntryId = 0
	clean.AddedBy = nil
	_, requester := queueContributor(member)
	p.lastSongRequestId++
	p.songRequests = append(p.songRequests, SongRequest{Id: p.lastSongRequestId, Track: clean, RequestedBy: requester})
	return nil
}

func (p *Party) ResolveSongRequest(host *Member, id int, approve bool) (SongRequest, *PartyError) {
	if !host.IsHost {
		return SongRequest{}, NewPartyError(403, "host_only", "Only the host can review song requests.")
	}
	at := slices.IndexFunc(p.songRequests, func(request SongRequest) bool { return request.Id == id })
	if at < 0 {
		return SongRequest{}, NewPartyError(404, "request_not_found", "That song request is no longer pending.")
	}
	request := p.songRequests[at]
	if approve {
		if ok, reason := p.Playback.addUpcoming(&host.MemberId, request.RequestedBy, []*Track{&request.Track}, false); !ok {
			return SongRequest{}, NewPartyError(409, reason, fmt.Sprintf("Queue is full (maximum %d upcoming songs).", config.MaxUpcomingQueue))
		}
	}
	p.songRequests = slices.Delete(p.songRequests, at, at+1)
	return request, nil
}

func (p *Party) removeSongRequests(memberId string) {
	p.songRequests = slices.DeleteFunc(p.songRequests, func(request SongRequest) bool {
		return request.RequestedBy.MemberId == memberId
	})
}
