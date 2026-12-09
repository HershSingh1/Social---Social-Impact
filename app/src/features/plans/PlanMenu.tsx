// Figma: 4387:9667, the plan's ••• menu: the plan's name, then Add to calendar, Edit plan and Cancel plan, each shown
// only to someone who can use it. The page decides which rows show and what Edit and Cancel open; the calendar sheets
// live here.
import { ActionMenu, type MenuAction } from '../groups/ActionMenu';
import { useAddToCalendar } from '../calendar/PlanCalendar';
import type { Plan } from './plan';

type Props = {
  plan: Plan; userId: string; visible: boolean; onClose: () => void;
  canAddToCalendar: boolean; onEdit?: () => void; onCancel?: () => void;
};

export function PlanMenu({ plan, userId, visible, onClose, canAddToCalendar, onEdit, onCancel }: Props) {
  const calendar = useAddToCalendar({ plan, userId });
  const actions: MenuAction[] = [];
  if (canAddToCalendar) actions.push({ key: 'calendar', icon: 'calendar', label: 'Add to calendar', onPress: () => { void calendar.open({ quiet: true }); } });
  if (onEdit) actions.push({ key: 'edit', icon: 'pen-line', label: 'Edit plan', onPress: onEdit });
  if (onCancel) actions.push({ key: 'cancel', icon: 'x', label: 'Cancel plan', onPress: onCancel });
  return <>
    <ActionMenu title={plan.name} visible={visible} onClose={onClose} actions={actions} />
    {calendar.sheets}
  </>;
}
