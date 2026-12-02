import '../../styles/profile-bucket-album.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi, screensApi } from '../../api';
import { AlbumPhone } from '../../components/screens/AlbumPhone';
import { Badge, ConfirmButton, DataState, ErrorBanner, errorText } from '../../components/ui';
import { when } from '../../lib/json';
import { albumCounts, audienceLabel, reportLabel } from '../../lib/profileBucketAlbum';
import type { AlbumScreen as AlbumData } from '../../lib/profileBucketAlbumTypes';
import { PlanPicker, SubjectBar, type ScreenProps } from './shared';

/** Album, Figma 6.2 (4208:5370) and the photo viewer (4198:4490). Data from admin_screen_album; the edit panel moderates items. */
export function AlbumScreen({ params, setParams }: ScreenProps) {
  const planId = params.plan;
  const [viewingId, setViewingId] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['screen', 'album', planId], queryFn: () => screensApi.album({ plan_id: planId }), enabled: !!planId });
  const viewer = params.as;
  const preview = useQuery({ queryKey: ['screen', 'album-viewer', planId, viewer], queryFn: () => screensApi.albumViewer(planId, viewer), enabled: !!planId && !!viewer });
  const change = (plan: string) => { setViewingId(null); setParams({ plan }); };

  return (
    <>
      <section className="studio-col" aria-label="Album preview">
        {!planId ? <PlanPicker label="Choose a plan to see its album" onPick={change} /> : (
          <div className="studio-stage">
            <DataState query={query} label="the album" empty="Plan not found." isEmpty={d => !d?.plan?.id}>
              {album => <>
                <SubjectBar kind="Plan" name={album.plan.experience_name ?? 'Untitled plan'} onChange={() => change('')} />
                {!viewer ? <p className="hint">Choose a person to see their album.</p> : (
                  <DataState query={preview} label="this person’s album" empty="This album isn’t available">
                    {data => {
                      if (data.status !== 'ready') {
                        const empty = {
                          unavailable: ['This album isn’t available', 'You can only open albums for outings you were invited to.'],
                          cancelled: ['This outing was cancelled', 'Cancelled outings don’t have an album.'],
                          upcoming: ['The album opens after the outing', 'Photos, ratings and reviews open once the outing has ended.'],
                        }[data.status];
                        return <div className="banner warn"><strong>{empty[0]}</strong><p>{empty[1]}</p></div>;
                      }
                      const photos = data.album.items.filter(i => i.kind === 'photo');
                      const viewing = photos.find(i => i.id === viewingId) ?? null;
                      return <>
                        <div className="tabs compact pba-tabs" role="group" aria-label="Album preview view">
                          <button type="button" className={viewing ? '' : 'on'} aria-pressed={!viewing} onClick={() => setViewingId(null)}>Album</button>
                          <button type="button" className={viewing ? 'on' : ''} aria-pressed={!!viewing} disabled={!photos.length}
                            onClick={() => setViewingId(viewingId ?? photos[0]?.id ?? null)}>Photo viewer</button>
                        </div>
                        <AlbumPhone album={data.album} viewing={viewing} canAdd={data.can_add} />
                        {photos.length > 0 && <p className="hint">The preview uses album metadata. Photo files are private.</p>}
                      </>;
                    }}
                  </DataState>
                )}
              </>}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!planId ? <p className="hint">Open a plan to moderate its album.</p> : (
            <DataState query={query} label="the album" empty="Plan not found." isEmpty={d => !d?.plan?.id}>
              {album => <AlbumEdit key={planId} planId={planId} album={album} />}
            </DataState>
          )}
          <p style={{ marginTop: 12 }}><Link to="/media" className="btn">Open Media</Link></p>
        </section>
      </aside>
    </>
  );
}

function AlbumEdit({ planId, album }: { planId: string; album: AlbumData }) {
  const qc = useQueryClient();
  const [reportedOnly, setReportedOnly] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['screen', 'album', planId] }); void qc.invalidateQueries({ queryKey: ['screen', 'album-viewer', planId] }); void qc.invalidateQueries({ queryKey: ['album'] }); };
  const remove = useMutation({
    mutationFn: (id: string) => peopleApi.removeAlbumItem(id),
    onSuccess: () => { setMsg({ ok: true, text: 'Item removed from the album.' }); refresh(); },
    onError: e => {
      const gone = e instanceof Error && e.message.includes('album_item_not_found');
      setMsg({ ok: false, text: gone ? 'That item was already removed.' : errorText(e) });
      if (gone) refresh();
    },
  });
  const tally = albumCounts(album.items);
  const items = reportedOnly ? album.items.filter(i => i.report_count > 0) : album.items;
  const { counts } = album;

  return (
    <div className="stack">
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <p style={{ margin: 0 }}><Badge tone={album.plan.state === 'cancelled' ? 'bad' : 'neutral'}>{album.plan.state}</Badge> <span className="sub">{when(album.plan.start_at)} · {album.outing.going_count} going · {album.outing.attended_yes} went</span></p>
      <div className="pba-tally" aria-label="Album counts">
        <Badge>{counts.photos} {counts.photos === 1 ? 'photo' : 'photos'}</Badge>
        <Badge>{counts.notes} {counts.notes === 1 ? 'note' : 'notes'}</Badge>
        <Badge>{counts.shared_to_group} shared with the group</Badge>
        <Badge tone={counts.reported_items > 0 ? 'bad' : 'neutral'}>{counts.reported_items} reported ({counts.total_reports} reports)</Badge>
      </div>
      <label className="check"><input type="checkbox" checked={reportedOnly} onChange={e => setReportedOnly(e.target.checked)} /> Reported only ({tally.reportedItems} of {tally.items})</label>
      {items.length === 0 ? <p className="hint">{reportedOnly ? 'No reported items.' : 'No photos or notes on this plan.'}</p> : (
        <ul className="pba-rows">
          {items.map(i => {
            const label = `${i.kind === 'photo' ? 'Photo' : 'Note'} by ${i.uploader_name ?? 'someone'}`;
            return (
              <li key={i.id} className="col" aria-label={label}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>
                    <Badge>{i.kind === 'photo' ? 'Photo' : 'Note'}</Badge> {i.uploader_name ?? 'Unknown uploader'}<br />
                    <span className="sub">{audienceLabel(i.audience)} · {when(i.created_at)}</span>
                  </span>
                  {i.report_count > 0 && <Badge tone="bad">{reportLabel(i.report_count)}</Badge>}
                </div>
                {i.reports.length > 0 && (
                  <details>
                    <summary>Who reported it ({i.reports.length})</summary>
                    <ul className="pba-reports">{i.reports.map(r => <li key={`${r.user_id}-${r.created_at}`}>{r.display_name ?? 'Someone'} · {when(r.created_at)}</li>)}</ul>
                  </details>
                )}
                <div className="actions">
                  <ConfirmButton label={`Remove ${i.kind}`} prompt={`Remove this ${i.kind} by ${i.uploader_name ?? 'someone'} from the album? This can't be undone.`} confirmLabel="Remove" busy={remove.isPending}
                    onConfirm={() => remove.mutate(i.id)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">Notes{'’'} text and photo files are never shown to admins. Removing deletes the item for everyone on the plan.</p>
    </div>
  );
}
