import '../../styles/profile-bucket-album.css';
import { initials } from '../../lib/screens';
import { albumDate, albumSubtitle, capRows, formatStat, reportLabel, tintIndex, togetherLabel } from '../../lib/profileBucketAlbum';
import type { AlbumItem, AlbumScreen } from '../../lib/profileBucketAlbumTypes';
import { Icon, PhoneFrame } from '../phone';
import { PbaIcon } from './pbaIcons';

// Drawn to the Figma frames "6.2 Album · revised" (4208:5370) and "Album -> photo viewer" (4198:4490); with
// `viewing` set the viewer replaces the grid. Photos are neutral tinted blocks: admin_screen_album returns no storage
// path, and no note text, so a note is a "Note" tile. Report counts are an admin addition (a red flag on the tile).
// Not drawn: the "How was it?" rating card (it is the viewer's own answer, and the response has none) and the
// "Rating saved" toast, which is app feedback and not a state of the data.

const MAX_TILES = 12;

function Tile({ item }: { item: AlbumItem }) {
  const photo = item.kind === 'photo';
  return (
    <span className={`ph-pba-tile-photo ${photo ? `t${tintIndex(item.id)}` : 'note'}`}>
      <PbaIcon name={photo ? 'image' : 'note'} size={photo ? 28 : 22} color={photo ? '#a88e96' : '#6b4e58'} />
      {!photo && <span className="ph-pba-notelabel">Note</span>}
      {item.audience === 'group' && <span className="ph-pba-grouptag">Group</span>}
      {item.report_count > 0 && <span className="ph-pba-flag"><PbaIcon name="flag" size={11} color="#fff" />{item.report_count}</span>}
    </span>
  );
}

export function AlbumPhone({ album, viewing, scale }: { album: AlbumScreen; viewing: AlbumItem | null; scale?: number }) {
  const { plan, counts, outing, items } = album;
  const title = plan.experience_name || 'Untitled plan';
  const subtitle = albumSubtitle(plan.start_at, plan.group_name);
  const index = viewing ? items.findIndex(i => i.id === viewing.id) : -1;

  if (viewing) {
    return (
      <PhoneFrame
        scale={scale ?? 0.9}
        label={`Preview of the photo viewer on ${title}: ${viewing.kind === 'photo' ? 'photo' : 'note'} ${index + 1} of ${items.length}, added by ${viewing.uploader_name ?? 'someone'}${viewing.report_count > 0 ? `, ${reportLabel(viewing.report_count).toLowerCase()}` : ''}`}
      >
        <div className="ph-pba-viewbar">
          <span className="ph-pba-iconbtn"><PbaIcon name="close" size={24} /></span>
          <span className="ph-headline">{index + 1} of {items.length}</span>
          <span className="ph-pba-iconbtn"><Icon name="share" size={24} /></span>
        </div>
        <div className="ph-content ph-pba-viewer">
          <div className={`ph-pba-bigtile ${viewing.kind === 'photo' ? `t${tintIndex(viewing.id)}` : 'note'}`}>
            <PbaIcon name={viewing.kind === 'photo' ? 'image' : 'note'} size={64} color={viewing.kind === 'photo' ? '#a88e96' : '#6b4e58'} />
            {viewing.kind === 'note' && <span className="ph-caption">The note{'’'}s text isn{'’'}t shown to admins.</span>}
          </div>
          <div className="ph-pba-added">
            <span className="ph-avatar strong">{initials(viewing.uploader_name ?? '?')}</span>
            <div className="ph-pba-text">
              <div className="ph-subhead">Added by {viewing.uploader_name ?? 'someone'}</div>
              <div className="ph-caption">{[albumDate(viewing.created_at), title].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
          {viewing.report_count > 0 && <div className="ph-pba-reported"><PbaIcon name="flag" size={14} color="#9b1c31" />{reportLabel(viewing.report_count)}</div>}
        </div>
      </PhoneFrame>
    );
  }

  const tiles = items.length > MAX_TILES ? capRows(items, MAX_TILES - 1) : { shown: items, hidden: 0 };
  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      label={`Preview of the album for ${title}${subtitle ? `, ${subtitle}` : ''}: ${outing.attended_yes} went, ${counts.photos} photos, ${counts.notes} notes, ${counts.shared_to_group} shared with the group, ${counts.reported_items} reported`}
      footer={<div className="ph-footer"><span className="ph-btn primary">Add photos</span></div>}
    >
      <div className="ph-nav">
        <span className="ph-nav-side"><span className="ph-pba-iconbtn"><Icon name="chevron-left" size={24} /></span></span>
        <div className="ph-nav-title"><div className="ph-headline">{title}</div>{subtitle && <div className="ph-caption">{subtitle}</div>}</div>
        <span className="ph-nav-side right"><span className="ph-pba-iconbtn"><Icon name="share" size={24} /></span></span>
      </div>
      <div className="ph-content ph-pba-album">
        <div className="ph-pba-card stats thin">
          <div className="ph-pba-stat"><div className="ph-pba-statnum">{formatStat(outing.attended_yes)}</div><div className="ph-caption">went</div></div>
          <div className="ph-pba-stat"><div className="ph-pba-statnum">{formatStat(counts.photos)}</div><div className="ph-caption">photos</div></div>
          <div className="ph-pba-stat"><div className="ph-pba-statnum">{togetherLabel(plan.start_at, plan.end_at)}</div><div className="ph-caption">together</div></div>
        </div>
        <div className="ph-pba-albumhead"><span className="ph-over">Shared album</span><span className="ph-pba-addlink">Add photos</span></div>
        {items.length === 0 && <div className="ph-empty">No photos or notes yet.</div>}
        <div className="ph-pba-grid">
          {tiles.shown.map(i => <Tile key={i.id} item={i} />)}
          {tiles.hidden > 0 && <span className="ph-pba-tile-photo rest">+{tiles.hidden}</span>}
        </div>
      </div>
    </PhoneFrame>
  );
}
