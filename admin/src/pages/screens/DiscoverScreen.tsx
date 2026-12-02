import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { AppPreview, DiscoverLoading } from '../../components/AppPreview';
import { Badge, DataState, TextField, useDebounced } from '../../components/ui';
import { formFromExperience } from '../../lib/listingForm';
import { SubjectBar, type ScreenProps } from './shared';

/** Discover and Event detail (Figma 4.1 / 4.4), drawn from one published listing. Works without a "view as" user. */
export function DiscoverScreen({ params, setParams }: ScreenProps) {
  const id = params.listing;
  const query = useQuery({ queryKey: ['experience', id], queryFn: () => api.getExperience(id), enabled: !!id });
  const collections = useQuery({ queryKey: ['collections'], queryFn: api.listCollections, enabled: !!id });
  return (
    <>
      <section className="studio-col" aria-label="Discover preview">
        {!id ? <ListingPicker onPick={listing => setParams({ listing })} /> : (
          <div className="studio-stage">
            {query.isPending ? <DiscoverLoading /> : <DataState query={query} label="this listing" empty="Listing not found." isEmpty={d => !d}>
              {listing => (
                <>
                  <SubjectBar kind="Listing" name={listing.name} onChange={() => setParams({ listing: '' })} />
                  {listing.status === 'published' ? <AppPreview form={formFromExperience(listing)} /> :
                    <div className="banner warn" role="status"><strong>This listing was removed</strong>
                      <p>Existing plans still keep the activity details that were originally sent.</p></div>}
                </>
              )}
            </DataState>}
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          <p className="hint">Discover and Event detail are drawn from a listing. Change the listing itself, or choose which listings are featured in a collection.</p>
          <div className="actions" style={{ marginTop: 12 }}>
            {id && <Link to={`/listings/${id}`} className="btn primary">Edit this listing</Link>}
            <Link to="/collections" className="btn">Open Collections</Link>
            <Link to="/catalog" className="btn">Open Catalog</Link>
          </div>
          {id && (
            <div style={{ marginTop: 16 }}>
              <h3>Featured in collections</h3>
              <DataState query={collections} label="collections" empty="This listing is not in any collection." isEmpty={d => !d.some(c => c.experience_ids.includes(id))}>
                {all => (
                  <ul className="picker-list" style={{ marginTop: 8 }}>
                    {all.filter(c => c.experience_ids.includes(id)).map(c => <li key={c.id}><span>{c.name} <span className="sub">{c.starts_on} to {c.ends_on}</span></span></li>)}
                  </ul>
                )}
              </DataState>
            </div>
          )}
        </section>
      </aside>
    </>
  );
}

/** Search box over published listings. Only published ones appear in the app, so only those are offered. */
function ListingPicker({ onPick }: { onPick: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const query = useQuery({
    queryKey: ['experiences', q, 'published', false, 0, 'studio'],
    queryFn: () => api.listExperiences({ search: q, status: 'published', placeholder_only: false, lim: 10, off: 0 }),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="stack studio-bar" role="search" aria-label="Choose a listing">
      <h2>Choose a published listing</h2>
      <TextField label="Search listings by name" value={search} onChange={setSearch} />
      <DataState query={query} label="listings" empty="No published listings match." isEmpty={d => d.length === 0}>
        {list => (
          <ul className="picker-list">
            {list.map(e => (
              <li key={e.id}>
                <span>{e.name} <Badge>{e.category}</Badge></span>
                <button type="button" className="btn small" aria-label={`Preview ${e.name}`} onClick={() => onPick(e.id)}>Preview</button>
              </li>
            ))}
          </ul>
        )}
      </DataState>
    </div>
  );
}
