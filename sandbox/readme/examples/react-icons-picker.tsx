import { useState } from 'react';
import { Icon, listIconCategories, searchIcons } from '@editora/react-icons';

export default function IconPicker({ onPick }: { onPick?: (name: string) => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const results = searchIcons(query, { category: category || undefined, limit: 60 });

  return (
    <div style={{ display: 'grid', gap: 8, font: '14px system-ui, sans-serif' }}>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search icons" aria-label="Search icons" />
      <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
        <option value="">All categories</option>
        {listIconCategories().map(({ name, count }) => (
          <option key={name} value={name}>{name} ({count})</option>
        ))}
      </select>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {results.map(({ name, matchedBy, matched }) => (
          <button key={name} type="button" onClick={() => onPick?.(name)} title={matchedBy === 'name' ? name : `${name} · ${matched}`}>
            <Icon name={name} size={20} />
          </button>
        ))}
      </div>
    </div>
  );
}
