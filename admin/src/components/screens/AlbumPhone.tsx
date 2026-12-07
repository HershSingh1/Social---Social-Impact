import '../../styles/profile-bucket-album.css';
import { initials } from '../../lib/screens';
import { albumDate, albumSubtitle, capRows, formatStat, togetherLabel } from '../../lib/profileBucketAlbum';
import type { AlbumItem, AlbumScreen } from '../../lib/profileBucketAlbumTypes';
import { Icon, PhoneFrame } from '../phone';
import { PbaIcon } from './pbaIcons';

// 6.2 Album (4208:5370) and photo viewer (4198:4490) in Drafts · Claude.
const MAX_TILES = 12;

export function AlbumPhone({ album, viewing, canAdd, scale }: { album: AlbumScreen; viewing: AlbumItem | null; canAdd: boolean; scale?: number }) {
  const { plan, outing } = album;
  const photos = album.items.filter(item => item.kind === 'photo');
  const title = plan.experience_name || 'Untitled plan';
  const subtitle = albumSubtitle(plan.start_at, plan.group_name);
  const index = viewing ? photos.findIndex(i => i.id === viewing.id) : -1;

  if (viewing) {
    return (
      <PhoneFrame
        scale={scale ?? 0.9}
        label={`Photo ${index + 1} of ${photos.length}, added by ${viewing.uploader_name ?? 'someone'}`}
      >
        <div className="ph-pba-viewbar">
          <span className="ph-pba-iconbtn"><PbaIcon name="close" size={24} /></span>
          <span className="ph-headline">Photo {index + 1} of {photos.length}</span>
        </div>
        <div className="ph-content ph-pba-viewer">
          <div className="ph-pba-bigtile">
            <PbaIcon name="image" size={48} color="#a88e96" />
            <span className="ph-caption">Photo preview unavailable</span>
          </div>
          <div className="ph-pba-added">
            <span className="ph-avatar strong">{initials(viewing.uploader_name ?? '?')}</span>
            <div className="ph-pba-text">
              <div className="ph-subhead">Added by {viewing.uploader_name ?? 'someone'}</div>
              <div className="ph-caption">{[albumDate(viewing.created_at), title].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
        </div>
      </PhoneFrame>
    );
  }

  const tiles = photos.length > MAX_TILES ? capRows(photos, MAX_TILES - 1) : { shown: photos, hidden: 0 };
  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      label={`Preview of the album for ${title}${subtitle ? `, ${subtitle}` : ''}: ${outing.attended_yes} went, ${photos.length} photos`}
      footer={canAdd ? <div className="ph-footer"><span className="ph-btn primary">Add photos</span></div> : undefined}
    >
      <div className="ph-nav">
        <span className="ph-nav-side"><span className="ph-pba-iconbtn"><Icon name="chevron-left" size={24} /></span></span>
        <div className="ph-nav-title"><div className="ph-headline">{title}</div>{subtitle && <div className="ph-caption">{subtitle}</div>}</div>
        <span className="ph-nav-side right" />
      </div>
      <div className="ph-content ph-pba-album">
        <div className="ph-pba-card stats thin">
          <div className="ph-pba-stat"><div className="ph-pba-statnum">{formatStat(outing.attended_yes)}</div><div className="ph-caption">went</div></div>
          <div className="ph-pba-stat"><div className="ph-pba-statnum">{formatStat(photos.length)}</div><div className="ph-caption">photos</div></div>
          <div className="ph-pba-stat"><div className="ph-pba-statnum">{togetherLabel(plan.start_at, plan.end_at)}</div><div className="ph-caption">together</div></div>
        </div>
        <div className="ph-pba-albumhead"><span className="ph-over">Shared album</span>{canAdd && <span className="ph-pba-addlink">Add photos</span>}</div>
        {photos.length === 0 && <div className="ph-empty"><strong>No photos yet</strong><p>{canAdd ? 'Add the first one.' : 'Only people who went can add photos.'}</p></div>}
        <div className="ph-pba-grid">
          {tiles.shown.map(i => <span key={i.id} className="ph-pba-tile-photo" aria-label="Photo preview unavailable"><PbaIcon name="image" size={28} color="#a88e96" /></span>)}
          {tiles.hidden > 0 && <span className="ph-pba-tile-photo rest">+{tiles.hidden}</span>}
        </div>
      </div>
    </PhoneFrame>
  );
}
