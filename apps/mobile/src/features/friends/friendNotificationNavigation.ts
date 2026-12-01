import * as Notifications from 'expo-notifications';

const friendNotificationKinds = new Set(['friend-nudge', 'friend-nudge-ack', 'friend-toilet-finished']);

export function getFriendUserIdFromNotificationResponse(response: Notifications.NotificationResponse) {
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const data = response.notification.request.content.data;
  return friendNotificationKinds.has(typeof data.kind === 'string' ? data.kind : '') &&
    typeof data.friendUserId === 'string' &&
    data.friendUserId.length > 0
    ? data.friendUserId
    : null;
}

export function subscribeToFriendNotificationResponses(onOpen: (friendUserId: string) => void) {
  let active = true;
  const handledIdentifiers = new Set<string>();
  const handle = (response: Notifications.NotificationResponse) => {
    const friendUserId = getFriendUserIdFromNotificationResponse(response);
    if (!active || !friendUserId) return;
    const identifier = response.notification.request.identifier;
    if (!handledIdentifiers.has(identifier)) {
      handledIdentifiers.add(identifier);
      onOpen(friendUserId);
    }
    try {
      const latest = Notifications.getLastNotificationResponse();
      if (
        latest?.notification.request.identifier === identifier &&
        latest.actionIdentifier === response.actionIdentifier
      ) {
        Notifications.clearLastNotificationResponse();
      }
    } catch {
      // Live taps still work on platforms without a readable native response cache.
    }
  };
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);

  void Promise.resolve()
    .then(() => {
      if (!active) return;
      const response = Notifications.getLastNotificationResponse();
      if (response) handle(response);
    })
    .catch(() => undefined);

  return () => {
    active = false;
    subscription.remove();
  };
}
