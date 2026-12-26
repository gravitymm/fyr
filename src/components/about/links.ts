import type { MouseEvent } from 'react';
import type { BentoLinkItem } from '../../../shared/types';
import { resolveHref } from '../bento/bentoGrid12';
import { Code2, Flame, Globe, Link2, Mail, MapPin, MessageCircle, PawPrint, Play, Send, Share2, Tv, type GlyphComponent } from './glyphs';
import type { ShapeName } from './shapes';

export interface LinkVisual {
  Icon: GlyphComponent;
  bg: string;
  color: string;
  shape: ShapeName;
  isCopy: boolean;
}

/** Все ссылки одного приглушённого тона, сервис отличают значок и фигура. */
export function getLinkVisual(link: BentoLinkItem): LinkVisual {
  const hay = `${link.label} ${link.url} ${link.value}`.toLowerCase();
  const make = (Icon: GlyphComponent, shape: ShapeName, isCopy = false): LinkVisual => ({
    Icon,
    shape,
    isCopy,
    bg: 'var(--md-secondary-container)',
    color: 'var(--md-on-secondary-container)',
  });
  if (hay.includes('blink') || hay.includes('блинк')) return make(MapPin, 'puffy');
  if (/тгк|канал|channel/.test(hay)) return make(Link2, 'sunny');
  if (hay.includes('telegram') || hay.includes('t.me')) return make(Send, 'cookie9');
  if (hay.includes('discord')) return make(MessageCircle, 'flower', true);
  if (hay.includes('vk.com') || /\bvk\b|вк/.test(hay)) return make(Share2, 'cookie12');
  if (hay.includes('boosty')) return make(Flame, 'verySunny');
  if (hay.includes('furaffinity') || /\bfa\b/.test(hay)) return make(PawPrint, 'gem');
  if (hay.includes('youtube') || hay.includes('youtu.be')) return make(Play, 'puffy');
  if (hay.includes('twitch')) return make(Tv, 'gem');
  if (hay.includes('github')) return make(Code2, 'cookie12');
  if (hay.includes('twitter') || hay.includes('x.com')) return make(Share2, 'sunny');
  if (hay.includes('mail') || (hay.includes('@') && hay.includes('.'))) return make(Mail, 'clover');
  return make(Globe, 'sunny');
}

export interface LinkActionContext {
  interactive: boolean;
  onCopySuccess: (msg: string) => void;
  onNavigatePath: (path: string) => void;
}

export function resolveLink(link: BentoLinkItem, ctx: LinkActionContext) {
  const visual = getLinkVisual(link);
  const href = resolveHref(link.url);
  const isCopy = visual.isCopy || !href;
  const label = (link.label || '').trim() || link.value || 'Ссылка';
  const value = (link.value || '').trim();
  const external = !isCopy && href && !href.startsWith('/');

  const onClick = (e: MouseEvent) => {
    if (!ctx.interactive) {
      e.preventDefault();
      return;
    }
    if (isCopy) {
      e.preventDefault();
      const val = link.value || link.label;
      if (val) {
        void navigator.clipboard?.writeText(val).catch(() => undefined);
        ctx.onCopySuccess(`Скопировано: ${val}`);
      }
      return;
    }
    if (href && href.startsWith('/')) {
      e.preventDefault();
      ctx.onNavigatePath(href);
    }
  };

  return {
    visual,
    isCopy,
    label,
    value: value === label ? '' : value,
    anchorProps: {
      href: isCopy ? '#copy' : href || '#',
      target: external ? '_blank' : undefined,
      rel: external ? 'noreferrer' : undefined,
      onClick,
    },
  };
}
