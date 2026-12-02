import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi } from '../api';
import { GroupSelect } from '../components/pickers';
import { Badge, ConfirmButton, DataState, ErrorBanner, MoreFields, PageHead, Pager, errorText } from '../components/ui';
import { n, s, when } from '../lib/json';

const SIZE = 24;

/** Metadata only: the backend deliberately doesn't return photo bytes or URLs. */
export function Media() {
  const qc = useQueryClient();
  const [group, setGroup] = useState('');
  const [reported, setReported] = useState(false);
  const [page, setPage] = useState(0);
  const query = useQuery({ queryKey: ['album', group, reported, page], queryFn: () => peopleApi.listAlbumItems({ group_id: group, reported_only: reported, lim: SIZE, off: page * SIZE }), placeholderData: keepPreviousData });
  const remove = useMutation({ mutationFn: (id: string) => peopleApi.removeAlbumItem(id), onSuccess: () => void qc.invalidateQueries({ queryKey: ['album'] }) });
  return (
    <>
      <PageHead title="Media" />
      <div className="toolbar">
        <GroupSelect value={group} onChange={v => { setGroup(v); setPage(0); }} />
        <label className="check"><input type="checkbox" checked={reported} onChange={e => { setReported(e.target.checked); setPage(0); }} /> Reported only</label>
      </div>
      {remove.isError && <ErrorBanner message={`Couldn't remove: ${errorText(remove.error)}`} />}
      <DataState query={query} label="album items" empty="No album items match." isEmpty={d => d.length === 0}>
        {items => (<>
          <div className="cards">{items.map((it, i) => {
            const id = s(it, 'id');
            return (
              <article className="item" key={id || i} aria-label={`Album item ${id}`}>
                <div className="row">
                  <strong>{s(it, 'group_name', 'group_id')}</strong>
                  {n(it, 'report_count') > 0 ? <Badge tone="bad">Reported {n(it, 'report_count')} times</Badge> : <Badge>Not reported</Badge>}
                  <Badge>{s(it, 'kind')}</Badge>
                </div>
                <p className="sub" style={{ margin: 0 }}>Added by {s(it, 'uploader_name') || 'unknown'} on {when(it.created_at)} · visible to {s(it, 'audience') || 'unknown'}</p>
                <MoreFields row={it} shown={['id', 'group_name', 'group_id', 'report_count', 'kind', 'audience', 'uploader_name', 'created_at']} />
                {id && <div><ConfirmButton label="Remove item" prompt="Remove this item from the album?" busy={remove.isPending} onConfirm={() => remove.mutate(id)} /></div>}
              </article>
            );
          })}</div>
          <Pager page={page} onPage={setPage} count={items.length} size={SIZE} />
        </>)}
      </DataState>
    </>
  );
}
