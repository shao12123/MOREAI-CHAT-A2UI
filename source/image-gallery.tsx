/**
 * A2UI 图集大图浏览。
 * 不复用 `@/im/ui/chat-window/image-lightbox`：那边只预览单张，不能左右切换一组图。
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface A2uiGalleryImage {
  url: string;
  alt: string;
  caption: string;
}

export function A2uiImageGallery({
  images,
  index,
  onClose,
  onIndexChange,
}: {
  images: A2uiGalleryImage[];
  index: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}) {
  const current = images[index];
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(false);
  }, [current?.url]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === 'ArrowLeft' && index > 0) {
        event.stopPropagation();
        onIndexChange(index - 1);
        return;
      }
      if (event.key === 'ArrowRight' && index < images.length - 1) {
        event.stopPropagation();
        onIndexChange(index + 1);
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [images.length, index, onClose, onIndexChange]);

  if (!current) return null;

  return createPortal(
    <div
      data-a2ui-image-gallery
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label="图片浏览"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="absolute top-4 right-4 z-[10001] flex items-center gap-2">
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-white tabular-nums">
          {index + 1} / {images.length}
        </span>
        <button
          type="button"
          className="inline-flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          aria-label="关闭"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      {index > 0 ? (
        <button
          type="button"
          className="absolute left-4 inline-flex size-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          aria-label="上一张"
          onClick={() => onIndexChange(index - 1)}
        >
          <ChevronLeft className="size-5" />
        </button>
      ) : null}
      {index < images.length - 1 ? (
        <button
          type="button"
          className="absolute right-4 inline-flex size-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          aria-label="下一张"
          onClick={() => onIndexChange(index + 1)}
        >
          <ChevronRight className="size-5" />
        </button>
      ) : null}
      {hidden ? (
        <p className="text-sm text-white/70">这张图暂时无法显示</p>
      ) : (
        <img
          src={current.url}
          alt={current.alt || current.caption}
          className="max-h-[90vh] max-w-[90vw] object-contain"
          onError={() => setHidden(true)}
        />
      )}
    </div>,
    document.body,
  );
}
