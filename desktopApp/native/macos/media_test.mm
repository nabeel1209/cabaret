// Standalone integration test against Apple's real metadata center, without playing audio.
#include "media.mm"
#include <cassert>

int main() {
    @autoreleasepool {
        active = true;
        publish(@"Jóga 🎵", @"Björk", @"Homogenic", @"", true, true, 12500, 300000, 1.25);
        MPNowPlayingInfoCenter *center = MPNowPlayingInfoCenter.defaultCenter;
        assert([center.nowPlayingInfo[MPMediaItemPropertyTitle] isEqualToString:@"Jóga 🎵"]);
        assert([center.nowPlayingInfo[MPMediaItemPropertyArtist] isEqualToString:@"Björk"]);
        assert([center.nowPlayingInfo[MPMediaItemPropertyAlbumTitle] isEqualToString:@"Homogenic"]);
        assert([center.nowPlayingInfo[MPMediaItemPropertyPlaybackDuration] doubleValue] == 300);
        assert([center.nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] doubleValue] == 12.5);
        assert([center.nowPlayingInfo[MPNowPlayingInfoPropertyPlaybackRate] doubleValue] == 1.25);
        assert(center.playbackState == MPNowPlayingPlaybackStatePlaying);
        publish(@"Jóga 🎵", @"Björk", @"Homogenic", @"", true, false, 42000, 300000, 1.25);
        assert([center.nowPlayingInfo[MPNowPlayingInfoPropertyPlaybackRate] doubleValue] == 0);
        assert([center.nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] doubleValue] == 42);
        assert(center.playbackState == MPNowPlayingPlaybackStatePaused);
        publish(@"", @"", @"", @"", false, false, 0, 0, 1);
        assert(center.nowPlayingInfo == nil);
        assert(center.playbackState == MPNowPlayingPlaybackStateStopped);
        puts("macOS Now Playing metadata, position, rate, pause and clear: PASS");
    }
}
