export type VisibilityEvent = 'pause' | 'release-camera' | 'visible';

/** Emits pause + release-camera when the page is hidden or unloaded (FR-019). */
export function watchVisibility(emit: (e: VisibilityEvent) => void, doc: Document = document, win: Window = window): () => void {
  const onVisibility = (): void => {
    if (doc.visibilityState === 'hidden') {
      emit('pause');
      emit('release-camera');
    } else {
      emit('visible');
    }
  };
  const onPageHide = (): void => {
    emit('pause');
    emit('release-camera');
  };
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pagehide', onPageHide);
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pagehide', onPageHide);
  };
}
