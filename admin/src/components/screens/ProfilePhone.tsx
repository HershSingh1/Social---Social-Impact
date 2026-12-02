import '../../styles/profile-bucket-album.css';
import { initials } from '../../lib/screens';
import { answersFromInterests, capRows, groupInterests, handleLine, interestLabel, levelHeader, statTiles } from '../../lib/profileBucketAlbum';
import type { ProfileScreen } from '../../lib/profileBucketAlbumTypes';
import { PhoneFrame } from '../phone';
import { PbaIcon } from './pbaIcons';

// Drawn to the Figma frame "6.3 My Profile" (4223:6224). With `sheet` on, the "Profile -> edit interests" sheet
// (4209:5305) opens over it. Stats, levels and interests use the selected member’s data.

const MAX_CHIPS = 10;

export function ProfilePhone({ profile, sheet, scale }: { profile: ProfileScreen; sheet: boolean; scale?: number }) {
  const name = profile.display_name || 'Unnamed';
  const answers = answersFromInterests(profile.interests);
  const groups = groupInterests(answers, profile.interest_vocabulary);
  const level = levelHeader(profile);
  const summary = groups.map(g => `${g.categories.length} ${g.label.toLowerCase()}`).join(', ');
  const chosen = groups[0]?.categories ?? [];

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
        {profile.stats.plans_done === 0 && <div className="ph-caption">Plans you went to show up here.</div>}

        <div className="ph-pba-card level">
          <div className="ph-pba-levelrow">
            <span className="ph-pba-tile"><PbaIcon name="award" size={20} /></span>
            <div className="ph-pba-text"><div className="ph-headline">{level.title}</div><div className="ph-caption">{level.note}</div></div>
          </div>
          <progress className="ph-pba-progress" aria-label="Progress to next level" max={1} value={level.progress} />
        </div>

        <div className="ph-pba-section">
          <div className="ph-pba-sectionhead"><span className="ph-pba-title2">Interests</span><span className="ph-pba-link">Edit</span></div>
          {chosen.length ? <ChipRow categories={chosen} /> : <div className="ph-pba-card">
            <div className="ph-headline">No interests yet</div>
            <div className="ph-caption">Pick at least 3 and Discover lists your matches first.</div>
            <span className="ph-pba-link">Add interests</span>
          </div>}
        </div>
      </div>
    </PhoneFrame>
  );
}

function ChipRow({ categories }: { categories: string[] }) {
  const { shown, hidden } = capRows(categories, MAX_CHIPS);
  return (
    <div className="ph-pba-chips yes">
      {shown.map(c => <span key={c} className="ph-pba-chip amber">{interestLabel(c)}</span>)}
      {hidden > 0 && <span className="ph-pba-chip plain">+{hidden} more</span>}
    </div>
  );
}
