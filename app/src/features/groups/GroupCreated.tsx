// Figma: 4322:7669 2.2b Group created (parity, file 2kbelG2zUMSgjLrSy0YLUF). The code shown here is the one the server
// issued on create; nothing is drawn before then. Copy confirms with the shared Toast.
import * as Clipboard from 'expo-clipboard';
import { Share, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Toast, useToast } from '../../ui';
import { Icon } from '@/ui/Icon';
import { color, space, type } from '../../ui/theme';
import { formatWhen } from '../../lib/time';
import { canSendText, sendText, type Person as Contact } from '../invites/contacts';
import { inviteMessage } from '../invites/message';
import { formatCode, shareText, spokenCode, type CreatedGroup } from './api';
import { GroupFrame, NavIcon } from './GroupFrame';

export type CreatedSummary = {
  groupName: string; group: CreatedGroup;
  /** Figo invites that went out, and how many did not. */
  invited: number; failed: number;
  /** People picked from the phone's contacts, who get the code by text. */
  texted: Contact[];
};

export function GroupCreated({ summary, onClose, onViewGroup }: {
  summary: CreatedSummary; onClose: () => void; onViewGroup: (groupId: string) => void;
}) {
  const { groupName, group, invited, failed, texted } = summary;
  const toast = useToast();
  const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

  return <GroupFrame title="Group created" left={<NavIcon icon="x" label="Close" onPress={onClose} />}
    footer={<>
      <Toast message={toast.message} icon={<Icon name="check" size={18} color={color.onPrimary} />} />
      <Button label="View group" onPress={async () => onViewGroup(group.groupId)} />
    </>}>
    <View style={styles.intro}>
      <Label accessibilityRole="header" style={type.title1}>{groupName} is ready</Label>
      <Label style={styles.secondary}>Share this code with friends so they can join {groupName}.</Label>
    </View>
    <Card>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Label style={styles.caption}>Group code</Label>
          <Label accessibilityLabel={`Group code ${spokenCode(group.code)}`} style={type.title1}>{formatCode(group.code)}</Label>
        </View>
        <Button label="Copy" accessibilityLabel="Copy group code" variant="secondary" size="small"
          onPress={async () => { await Clipboard.setStringAsync(group.code); toast.show('Code copied'); }} />
        <Button label="Share" accessibilityLabel="Share group code" size="small"
          onPress={async () => { await Share.share({ message: shareText(groupName, group.code) }); }} />
      </View>
      <Label style={styles.caption}>Valid until {formatWhen(group.expiresAt)}</Label>
    </Card>
    {invited > 0 && <Label accessibilityLiveRegion="polite" style={styles.secondary}>Invited {people(invited)} on Figo.</Label>}
    {failed > 0 && <Label accessibilityRole="alert" style={styles.secondary}>
      {failed === 1 ? '1 invite' : `${failed} invites`} didn’t send. Invite from the group page, or share the code.
    </Label>}
    {texted.length > 0 && <Button label={`Text the code to ${people(texted.length)}`} variant="secondary"
      errorMessage="Messages isn’t available, or the text wasn’t sent. Share the code instead."
      onPress={async () => {
        if (!(await canSendText())) throw new Error('no_sms');
        const result = await sendText(texted.map(p => p.number), inviteMessage(groupName, group.code));
        if (result === 'cancelled') throw new Error('not_sent');
      }} />}
  </GroupFrame>;
}

const styles = StyleSheet.create({
  intro: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  secondary: { color: color.textSecondary },
  caption: { ...type.caption, color: color.textSecondary },
});
