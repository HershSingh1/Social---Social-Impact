import '../../styles/profile-bucket-album.css';
import { initials } from '../../lib/screens';
import { bucketIdeaDetail, capRows, scopeLabel } from '../../lib/profileBucketAlbum';
import type { BucketIdea, BucketScreen } from '../../lib/profileBucketAlbumTypes';
import { Icon, PhoneFrame } from '../phone';
import { PbaIcon } from './pbaIcons';

// Bucket List (4223:6286) and the list picker (4171:1955) in Drafts · Claude.
const MAX_ROWS = 5;

function Nav({ canAdd }: { canAdd: boolean }) {
  return (
    <div className="ph-nav">
      <span className="ph-nav-side"><span className="ph-pba-iconbtn"><Icon name="chevron-left" size={24} /></span></span>
      <div className="ph-nav-title"><div className="ph-headline">Bucket list</div></div>
      <span className="ph-nav-side right">{canAdd && <span className="ph-pba-iconbtn"><Icon name="plus" size={24} /></span>}</span>
    </div>
  );
}

function Row({ idea }: { idea: BucketIdea }) {
  return (
    <div className="ph-pba-bkrow">
      <span className={`ph-pba-checkbox ${idea.done_at ? 'done' : ''}`}>{idea.done_at && <Icon name="check" size={14} color="#fff" />}</span>
      <div className="ph-pba-text"><div className="ph-subhead">{idea.title}</div><div className="ph-caption">{bucketIdeaDetail(idea)}</div></div>
      {!idea.done_at && <span className="ph-pba-planbtn">Plan</span>}
    </div>
  );
}

export function BucketPhone({ data, userName, groups, sheet, scale }: {
  data: BucketScreen; userName: string; groups: { id: string; name: string }[]; sheet: boolean; scale?: number;
}) {
  const scopeId = data.scope === 'group' ? data.group.id : '';
  const label = data.scope === 'group' ? data.group.name : scopeLabel('', groups);
  const hasAccess = data.scope === 'personal' || data.is_member;
  const description = hasAccess ? `${data.ideas.length} ideas` : 'membership required';

  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      tab="profile"
      label={`Preview of the bucket list for ${userName}, showing ${data.scope === 'group' ? `the group ${label}` : 'their own list'}: ${description}${sheet ? '. The list picker is open' : ''}`}
      overlay={sheet ? (
        <>
          <div className="ph-scrim" />
          <div className="ph-sheet ph-pba-sheet picker">
            <span className="ph-grab" />
            <div className="ph-sheet-title">Show bucket list for</div>
            <div className="ph-pba-options">
              {[{ id: '', name: 'Mine' }, ...groups].map(o => (
                <div key={o.id || 'mine'} className="ph-pba-option"><span className="ph-subhead">{o.name}</span><span className={`ph-pba-radio ${o.id === scopeId ? 'on' : ''}`} /></div>
              ))}
            </div>
            <span className="ph-pba-bigbtn">Done</span>
          </div>
        </>
      ) : undefined}
    >
      <Nav canAdd={hasAccess} />
      <div className="ph-content ph-pba-bucket">
        <span className="ph-pba-pill"><span className="ph-pba-pillavatar">{initials(userName)}</span><span className="ph-pba-pilllabel">{label}</span><PbaIcon name="chevron-down" size={14} color="#fff" /></span>
        {hasAccess ? <>
          <div className="ph-pba-addrow"><Icon name="plus" size={18} color="#a88e96" /><span>Add something you want to do</span></div>
          {data.ideas.length === 0 ? <div className="ph-pba-card list">
            <div className="ph-subhead">Nothing here yet</div>
            <div className="ph-caption">{data.scope === 'personal' ? 'Add things you want to try. Only you see them.' : 'Add things the group wants to do. Everyone in the group sees them.'}</div>
          </div> : <>
            <IdeaList title="To do" ideas={data.ideas.filter(idea => !idea.done_at)} />
            <IdeaList title="Done" ideas={data.ideas.filter(idea => idea.done_at)} />
          </>}
        </> : <div className="ph-empty">{userName} isn’t an active member of {label}.</div>}
      </div>
    </PhoneFrame>
  );
}

function IdeaList({ title, ideas }: { title: string; ideas: BucketIdea[] }) {
  if (ideas.length === 0) return null;
  const { shown, hidden } = capRows(ideas, MAX_ROWS);
  return (
    <div className="ph-pba-card list">
      <div className="ph-over">{title} · {ideas.length}</div>
      {shown.map(idea => <Row key={idea.id} idea={idea} />)}
      {hidden > 0 && <div className="ph-pba-more">+{hidden} more</div>}
    </div>
  );
}
