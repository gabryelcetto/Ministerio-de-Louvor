import { vi } from 'vitest';
import type { YouTubeWindow, YTPlayerOptions } from '@/features/repertorio/follow/youtube-clock';

/** API do YouTube de mentira: o "player" é um iframe no lugar do elemento, sem rede nenhuma. */
export function installFakeYouTube() {
  const setPlaybackRate = vi.fn();
  const happy = (window as unknown as { happyDOM?: { settings: Record<string, boolean> } })
    .happyDOM;
  if (happy) {
    happy.settings.disableIframePageLoading = true;
    happy.settings.handleDisabledFileLoadingAsSuccess = true;
  }
  (window as YouTubeWindow).YT = {
    Player: class {
      private frame = document.createElement('iframe');
      constructor(element: HTMLElement, options: YTPlayerOptions) {
        this.frame.setAttribute('src', `${options.host}/embed/${options.videoId}`);
        element.replaceWith(this.frame);
        queueMicrotask(() => options.events?.onReady?.());
      }
      setPlaybackRate = setPlaybackRate;
      playVideo() {}
      pauseVideo() {}
      seekTo() {}
      getCurrentTime() {
        return 0;
      }
      getDuration() {
        return 0;
      }
      destroy() {
        this.frame.remove();
      }
    },
  };
  return { setPlaybackRate };
}
