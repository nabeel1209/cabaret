#import <AppKit/AppKit.h>
#import <MediaPlayer/MediaPlayer.h>
#include <jni.h>
#include <atomic>

static JavaVM *vm;
static jclass bridge;
static jmethodID commandMethod;
static NSMutableArray *registrations;
static NSURLSessionDataTask *artTask;
static NSString *currentArt;
static std::atomic_bool active{false};

static NSString *string(JNIEnv *env, jstring value) {
    if (!value) return @"";
    const jchar *chars = env->GetStringChars(value, nullptr);
    NSString *result = [NSString stringWithCharacters:reinterpret_cast<const unichar *>(chars)
                                             length:env->GetStringLength(value)];
    env->ReleaseStringChars(value, chars);
    return result;
}

static void command(jint action, jlong position = 0) {
    JNIEnv *env = nullptr;
    bool attached = vm->GetEnv(reinterpret_cast<void **>(&env), JNI_VERSION_1_6) == JNI_EDETACHED;
    if (attached && vm->AttachCurrentThread(reinterpret_cast<void **>(&env), nullptr) != JNI_OK) return;
    if (!env) return;
    env->CallStaticVoidMethod(bridge, commandMethod, action, position);
    if (env->ExceptionCheck()) env->ExceptionClear();
    if (attached) vm->DetachCurrentThread();
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_music_bitchord_desktop_DesktopMacMedia_nativeStart(JNIEnv *env, jobject owner) {
    if (!bridge) {
        env->GetJavaVM(&vm);
        jclass cls = env->GetObjectClass(owner);
        bridge = reinterpret_cast<jclass>(env->NewGlobalRef(cls));
        commandMethod = env->GetStaticMethodID(cls, "onCommand", "(IJ)V");
        env->DeleteLocalRef(cls);
        if (!commandMethod) return JNI_FALSE;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        if (active) return;
        active = true;
        registrations = [NSMutableArray array];
        MPRemoteCommandCenter *center = MPRemoteCommandCenter.sharedCommandCenter;
        NSArray<MPRemoteCommand *> *commands = @[
            center.playCommand, center.pauseCommand, center.togglePlayPauseCommand,
            center.nextTrackCommand, center.previousTrackCommand, center.changePlaybackPositionCommand
        ];
        [commands enumerateObjectsUsingBlock:^(MPRemoteCommand *item, NSUInteger index, BOOL *) {
            item.enabled = YES;
            id token = [item addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
                if (!active) return MPRemoteCommandHandlerStatusCommandFailed;
                jlong position = index == 5 ? (jlong)(((MPChangePlaybackPositionCommandEvent *)event).positionTime * 1000) : 0;
                command((jint)index, position);
                return MPRemoteCommandHandlerStatusSuccess;
            }];
            [registrations addObject:@[item, token]];
        }];
    });
    return JNI_TRUE;
}

static void publish(NSString *title, NSString *artist, NSString *album, NSString *art,
                bool hasTrack, bool playing, jlong position, jlong duration, double rate) {
    if (!active) return;
    MPNowPlayingInfoCenter *center = MPNowPlayingInfoCenter.defaultCenter;
    if (!hasTrack) {
        [artTask cancel]; artTask = nil; currentArt = nil;
        center.nowPlayingInfo = nil;
        center.playbackState = MPNowPlayingPlaybackStateStopped;
        return;
    }
    NSMutableDictionary *info = [NSMutableDictionary dictionaryWithDictionary:@{
        MPMediaItemPropertyTitle: title,
        MPMediaItemPropertyArtist: artist,
        MPMediaItemPropertyAlbumTitle: album,
        MPMediaItemPropertyPlaybackDuration: @(MAX(0, duration) / 1000.0),
        MPNowPlayingInfoPropertyElapsedPlaybackTime: @(MAX(0, position) / 1000.0),
        MPNowPlayingInfoPropertyPlaybackRate: @(playing ? rate : 0),
        MPNowPlayingInfoPropertyDefaultPlaybackRate: @(rate),
        MPNowPlayingInfoPropertyMediaType: @(MPNowPlayingInfoMediaTypeAudio),
    }];
    bool sameArt = [art isEqualToString:currentArt];
    if (sameArt && center.nowPlayingInfo[MPMediaItemPropertyArtwork]) {
        info[MPMediaItemPropertyArtwork] = center.nowPlayingInfo[MPMediaItemPropertyArtwork];
    }
    center.nowPlayingInfo = info;
    center.playbackState = playing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
    if (!sameArt) {
        [artTask cancel]; artTask = nil; currentArt = art;
        NSURL *url = [NSURL URLWithString:art];
        if (![@[@"https", @"http"] containsObject:url.scheme.lowercaseString]) return;
        artTask = [NSURLSession.sharedSession dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *, NSError *error) {
            if (error || data.length == 0 || data.length > 8 * 1024 * 1024) return;
            NSImage *image = [[NSImage alloc] initWithData:data];
            if (!image) return;
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!active || ![currentArt isEqualToString:art]) return;
                NSMutableDictionary *updated = [center.nowPlayingInfo mutableCopy];
                updated[MPMediaItemPropertyArtwork] = [[MPMediaItemArtwork alloc] initWithBoundsSize:image.size
                    requestHandler:^NSImage *(CGSize) { return image; }];
                center.nowPlayingInfo = updated;
            });
        }];
        [artTask resume];
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_music_bitchord_desktop_DesktopMacMedia_nativeUpdate(
    JNIEnv *env, jobject, jstring titleValue, jstring artistValue, jstring albumValue,
    jstring artValue, jboolean hasTrack, jboolean playing, jlong position, jlong duration, jdouble rate
) {
    NSString *title = string(env, titleValue), *artist = string(env, artistValue);
    NSString *album = string(env, albumValue), *art = string(env, artValue);
    dispatch_async(dispatch_get_main_queue(), ^{
        publish(title, artist, album, art, hasTrack, playing, position, duration, rate);
    });
}

extern "C" JNIEXPORT void JNICALL
Java_com_music_bitchord_desktop_DesktopMacMedia_nativeStop(JNIEnv *, jobject) {
    dispatch_async(dispatch_get_main_queue(), ^{
        active = false;
        for (NSArray *entry in registrations) {
            MPRemoteCommand *item = entry[0];
            [item removeTarget:entry[1]];
            item.enabled = NO;
        }
        registrations = nil;
        [artTask cancel]; artTask = nil; currentArt = nil;
        MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
        MPNowPlayingInfoCenter.defaultCenter.playbackState = MPNowPlayingPlaybackStateStopped;
    });
}
