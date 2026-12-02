import '../../styles/profile-bucket-album.css';
import { initials } from '../../lib/screens';
import { ANSWER_LABEL, answersFromInterests, capRows, formatStat, groupInterests, handleLine, interestLabel, levelHeader, statTiles } from '../../lib/profileBucketAlbum';
import type { ProfileScreen } from '../../lib/profileBucketAlbumTypes';
import { Icon, PhoneFrame } from '../phone';
import { PbaIcon } from './pbaIcons';

// Drawn to the Figma frame "6.3 My Profile" (4223:6224). With `sheet` on, the "Profile -> edit interests" sheet
// (4209:5305) opens over it. The level header has no thresholds behind it yet, so it shows plans done and says so
// instead of "Explorer · Level 3" and a progress bar (see levelHeader). The avatar is initials: the admin never
// loads the stored photo. The bucket card shows counts, since admin_screen_profile returns counts and no items.

const MAX_CHIPS = 10;

export function ProfilePhone({ profile, sheet, scale }: { profile: ProfileScreen; sheet: boolean; scale?: number }) {
  const name = profile.display_name || 'Unnamed';
  const answers = answersFromInterests(profile.interests);
  const groups = groupInterests(answers, profile.interest_vocabulary);
  const level = levelHeader(profile.stats);
  const summary = groups.map(g => `${g.categories.length} ${g.label.toLowerCase()}`).join(', ');
  const [yes, maybe, no] = groups;

  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      tab="profile"
      label={`Preview of the profile for ${name}: ${handleLine(profile.username, profile.city) || 'no username or city'}, ${level.title}. ${level.note}. Interests: ${summary}${sheet ? '. The edit interests sheet is open' : ''}`}
      overlay={sheet ? (
        <>
          <div className="ph-scrim" />
          <div className="ph-sheet ph-pba-sheet">
            <span className="ph-grab" />
            <div className="ph-sheet-title">Interests</div>
            <div className="ph-pba-sub">Pick at least three.</div>
            <div className="ph-pba-chips tight">
              {profile.interest_vocabulary.map(c => (
                <span key={c} className={`ph-pba-chip ${answers[c] === 'yes' ? 'filled' : 'plain'}`}>{interestLabel(c)}</span>
              ))}
            </div>
            <span className="ph-pba-bigbtn">Save</span>
          </div>
        </>
      ) : undefined}
    >
      <div className="ph-content ph-pba-profile">
        <div className="ph-pba-head">
          <span className="ph-pba-avatar">{initials(name)}</span>
          <div className="ph-pba-who">
            <div className="ph-pba-name">{name}</div>
            <div className="ph-pba-handle">{handleLine(profile.username, profile.city)}</div>
          </div>
          <span className="ph-pba-iconbtn"><PbaIcon name="settings" size={22} /></span>
        </div>

        <div className="ph-pba-card stats">
          {statTiles(profile.stats).map(t => (
            <div key={t.label} className="ph-pba-stat"><div className="ph-pba-statnum">{t.value}</div><div className="ph-caption">{t.label}</div></div>
          ))}
        </div>

        <div className="ph-pba-card level">
          <div className="ph-pba-levelrow">
            <span className="ph-pba-tile"><PbaIcon name="award" size={20} /></span>
            <div className="ph-pba-text"><div className="ph-headline">{level.title}</div><div className="ph-caption">{level.note}</div></div>
          </div>
        </div>

        <div className="ph-pba-section">
          <div className="ph-pba-sectionhead"><span className="ph-pba-title2">Interests</span><span className="ph-pba-link">Edit</span></div>
          {profile.interests.length === 0 && <div className="ph-caption">No interests answered yet.</div>}
          {yes && yes.categories.length > 0 && <ChipRow categories={yes.categories} kind="yes" />}
          {maybe && maybe.categories.length > 0 && <div className="ph-pba-group"><div className="ph-over">{ANSWER_LABEL.maybe}</div><ChipRow categories={maybe.categories} kind="maybe" /></div>}
          {no && no.categories.length > 0 && <div className="ph-pba-group"><div className="ph-over">{ANSWER_LABEL.no}</div><ChipRow categories={no.categories} kind="no" /></div>}
        </div>

        <div className="ph-pba-card list">
          <div className="ph-pba-sectionhead"><span className="ph-pba-title2">Bucket list</span><span className="ph-pba-link">See all</span></div>
          <div className="ph-pba-countrow"><span className="ph-pba-tile small"><Icon name="check" size={16} /></span><span className="ph-pba-rowname">Wanted in groups</span><span className="ph-pba-count">{formatStat(profile.bucket.group_items)}</span></div>
          <div className="ph-pba-countrow"><span className="ph-pba-tile small"><PbaIcon name="bookmark" size={16} /></span><span className="ph-pba-rowname">Saved privately</span><span className="ph-pba-count">{formatStat(profile.bucket.personal_saves)}</span></div>
        </div>
      </div>
    </PhoneFrame>
  );
}

function ChipRow({ categories, kind }: { categories: string[]; kind: 'yes' | 'maybe' | 'no' }) {
  const { shown, hidden } = capRows(categories, MAX_CHIPS);
  return (
    <div className={`ph-pba-chips ${kind}`}>
      {shown.map(c => <span key={c} className={`ph-pba-chip ${kind === 'yes' ? 'amber' : 'plain'}`}>{interestLabel(c)}</span>)}
      {hidden > 0 && <span className="ph-pba-chip plain">+{hidden} more</span>}
    </div>
  );
}
