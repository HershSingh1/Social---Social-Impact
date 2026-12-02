import '../../styles/profile-bucket-album.css';
import { initials } from '../../lib/screens';
import { capRows, scopeLabel, sortBucketItems, wantLine } from '../../lib/profileBucketAlbum';
import type { BucketScreen } from '../../lib/profileBucketAlbumTypes';
import { Icon, PhoneFrame } from '../phone';
import { PbaIcon } from './pbaIcons';

// Drawn to the Figma frames "6.4 Bucket List" (4223:6286) and "Bucket list · switcher" (4171:1955), where the group
// pill replaces the Mine / group segmented control and a sheet lists the choices. "Bucket list -> add" (4199:4471)
// is the add sheet: it takes free text plus cost, count and end date, which admin_set_bucket_item can't set, so the
// admin adds a published listing from the edit panel and the phone shows the "Add something you want to do" row.
// Not drawn because admin_screen_bucket doesn't return them: "Seasonal ideas", the Done list with ratings, "$$$"
// cost lines and "3 of 9 done" progress.

const MAX_ROWS = { group: 8, personal: 5, saved: 3 };

function Nav() {
  return (
    <div className="ph-nav">
      <span className="ph-nav-side"><span className="ph-pba-iconbtn"><Icon name="chevron-left" size={24} /></span></span>
      <div className="ph-nav-title"><div className="ph-headline">Bucket list</div></div>
      <span className="ph-nav-side right"><span className="ph-pba-iconbtn"><Icon name="plus" size={24} /></span></span>
    </div>
  );
}

function Row({ name, caption, plan = true }: { name: string; caption: string; plan?: boolean }) {
  return (
    <div className="ph-pba-bkrow">
      <span className="ph-pba-checkbox" />
      <div className="ph-pba-text"><div className="ph-subhead">{name}</div><div className="ph-caption">{caption}</div></div>
      {plan && <span className="ph-pba-planbtn">Plan</span>}
    </div>
  );
}

export function BucketPhone({ data, userName, groups, sheet, scale }: {
  data: BucketScreen; userName: string; groups: { id: string; name: string }[]; sheet: boolean; scale?: number;
}) {
  const scopeId = data.scope === 'group' ? data.group.id : '';
  const label = data.scope === 'group' ? data.group.name : scopeLabel('', groups);
  const description = data.scope === 'group'
    ? (data.is_member ? `${data.total_items} items, ${data.total_wants} wants` : 'not a member of this group, so no items')
    : `${data.total_items} wanted items and ${data.total_saved} private saves`;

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
      <Nav />
      <div className="ph-content ph-pba-bucket">
        <span className="ph-pba-pill"><span className="ph-pba-pillavatar">{initials(userName)}</span><span className="ph-pba-pilllabel">{label}</span><PbaIcon name="chevron-down" size={14} color="#fff" /></span>
        <div className="ph-pba-addrow"><Icon name="plus" size={18} color="#a88e96" /><span>Add something you want to do</span></div>
        {data.scope === 'group' ? <GroupLists data={data} userName={userName} /> : <PersonalLists data={data} />}
      </div>
    </PhoneFrame>
  );
}

function GroupLists({ data, userName }: { data: Extract<BucketScreen, { scope: 'group' }>; userName: string }) {
  if (!data.is_member) return <div className="ph-pba-card list"><div className="ph-empty">{userName} isn{'’'}t in {data.group.name}, so there is no list to show.</div></div>;
  const { shown, hidden } = capRows(sortBucketItems(data.items), MAX_ROWS.group);
  return (
    <div className="ph-pba-card list">
      <div className="ph-over">To do · {data.total_items}</div>
      {shown.length === 0 && <div className="ph-pba-empty">Nothing on this list yet.</div>}
      {shown.map(i => <Row key={i.experience_id} name={i.name} caption={wantLine(i.want_count)} />)}
      {hidden > 0 && <div className="ph-pba-more">+{hidden} more</div>}
    </div>
  );
}

function PersonalLists({ data }: { data: Extract<BucketScreen, { scope: 'personal' }> }) {
  const items = capRows(sortBucketItems(data.items), MAX_ROWS.personal);
  const saved = capRows(data.saved, MAX_ROWS.saved);
  return (
    <>
      <div className="ph-pba-card list">
        <div className="ph-over">To do · {data.total_items}</div>
        {items.shown.length === 0 && <div className="ph-pba-empty">Nothing on the list yet.</div>}
        {items.shown.map(i => <Row key={`${i.experience_id}-${i.group_id}`} name={i.name} caption={i.group_name} />)}
        {items.hidden > 0 && <div className="ph-pba-more">+{items.hidden} more</div>}
      </div>
      <div className="ph-pba-card list">
        <div className="ph-over">Saved · {data.total_saved}</div>
        {saved.shown.length === 0 && <div className="ph-pba-empty">No private saves.</div>}
        {saved.shown.map(i => (
          <div key={i.experience_id} className="ph-pba-bkrow">
            <span className="ph-pba-savedicon"><PbaIcon name="bookmark" size={16} /></span>
            <div className="ph-pba-text"><div className="ph-subhead">{i.name}</div><div className="ph-caption">{i.category}</div></div>
          </div>
        ))}
        {saved.hidden > 0 && <div className="ph-pba-more">+{saved.hidden} more</div>}
      </div>
    </>
  );
}
