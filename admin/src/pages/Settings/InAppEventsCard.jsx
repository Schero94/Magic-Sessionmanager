import { SectionCard } from '../../components/ui';
import SettingsToggleRow from '../../components/SettingsToggleRow';
import { ProtectedNotice } from './SettingsBlocks';
import { useSettingsTranslate } from './hooks/useSettingsTranslate';

/**
 * "In-process events" (Alerts tab, 4.24): emits the selected security events
 * on `strapi.eventHub` as `magic-sessionmanager.<event>` so host code (for
 * example a Novu trigger) can react without a webhook. Uses the same event
 * selection as the webhooks and counts as a target for new-device
 * detection. A protected setting: read-only without Change protected
 * settings.
 *
 * @param {{ form: ReturnType<typeof import('./hooks/useSettingsForm').useSettingsForm> }} props Settings form.
 * @returns {import('react').ReactElement} Card.
 */
const InAppEventsCard = ({ form }) => {
  const { t } = useSettingsTranslate();
  const { settings, handleChange } = form;
  const locked = form.canChangeProtected === false;

  return (
    <SectionCard
      id="in-app-events"
      title={t('settings.inAppEvents.title', 'In-process events')}
      subtitle={t(
        'settings.inAppEvents.intro',
        'For your own Strapi code, for example to start a Novu notification. Nothing leaves the server.'
      )}
    >
      <SettingsToggleRow
        id="in-app-events-enabled"
        title={t('settings.inAppEvents.enable.label', 'Emit in-process events')}
        description={t(
          'settings.inAppEvents.enable.hint',
          'Emits the selected events on strapi.eventHub with the prefix magic-sessionmanager., for example magic-sessionmanager.login.new_device, with the same data as the signed webhook. Also turns on new-device detection.'
        )}
        checked={settings.enableInAppEvents === true}
        disabled={locked}
        onChange={(checked) => handleChange('enableInAppEvents', checked)}
      />
      {locked ? <ProtectedNotice /> : null}
    </SectionCard>
  );
};

export default InAppEventsCard;
