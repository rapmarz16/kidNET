import type { CatalogItem } from '@kidnet/shared';
import { useState } from 'react';
import { genreLabel } from '../lib/catalog.js';
import { WingArt } from './Art.js';

export interface ItemActions {
  isFavorite: (item: CatalogItem) => boolean;
  onToggleFavorite: (item: CatalogItem) => void;
  onLaunch: (item: CatalogItem) => void;
}

function Thumbnail({ item }: { item: CatalogItem }) {
  const [failed, setFailed] = useState(false);
  // Pack-relative paths are not web addresses, so only server-relative ones can be shown.
  const path = item.thumbnailPath;
  return path?.startsWith('/') && !failed ? (
    <img src={path} alt="" loading="lazy" onError={() => setFailed(true)} />
  ) : (
    <WingArt wing={item.wing} />
  );
}

export function ItemTile({ item, actions }: { item: CatalogItem; actions: ItemActions }) {
  const favorite = actions.isFavorite(item);
  return (
    <li className={`tile wing-${item.wing}`}>
      <button type="button" className="tile-open" onClick={() => actions.onLaunch(item)}>
        <Thumbnail item={item} />
        <strong>{item.title}</strong>
        {item.genre && <span>{genreLabel(item.genre)}</span>}
      </button>
      <button
        type="button"
        className="tile-star"
        aria-pressed={favorite}
        aria-label={`${item.title}: favorite`}
        onClick={() => actions.onToggleFavorite(item)}
      >
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
          <path
            d="M12 20.5C5 15.5 3 12 3 8.7A4.7 4.7 0 0 1 12 6.8a4.7 4.7 0 0 1 9 1.9c0 3.3-2 6.8-9 11.8z"
            fill={favorite ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </li>
  );
}

export function Shelf({ title, items, actions }: { title: string; items: CatalogItem[]; actions: ItemActions }) {
  if (items.length === 0) return null;
  return (
    <section className="shelf">
      <h2>{title}</h2>
      <ul className="shelf-row">
        {items.map((item) => (
          <ItemTile key={item.id} item={item} actions={actions} />
        ))}
      </ul>
    </section>
  );
}
