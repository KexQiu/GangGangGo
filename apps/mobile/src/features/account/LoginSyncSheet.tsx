import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../components/AppButton';
import { AppSheet } from '../../components/AppSheet';
import { useAppTheme } from '../../theme/themeProvider';
import { MOCK_LOGIN_ENABLED } from '../../config/auth';
import { AppleLoginAction } from './AppleLoginAction';
import { useAuthStore } from './authStore';
import { describeDisclosureFields, syncDisclosureFields } from './dataDisclosure';

const recordKinds = [
  { title: '菊花抬', fields: syncDisclosureFields.training },
  { title: '训练设置', fields: syncDisclosureFields.trainingPreferences },
  { title: '小账本', fields: syncDisclosureFields.habit },
  { title: '蹲会儿', fields: syncDisclosureFields.toilet },
  { title: '常用小信号', fields: syncDisclosureFields.signalPresets },
];

export function LoginSyncSheet({
  visible,
  onClose,
  onMockConfirm,
  source,
}: {
  visible: boolean;
  onClose: () => void;
  onMockConfirm?: () => void;
  source: 'settings' | 'friend';
}) {
  const { colors } = useAppTheme();
  const authLoading = useAuthStore((state) => state.isLoading);
  const closeBeforeLogin = () => {
    // 授权后正在提交登录时，避免将“暂不登录”误表现为可撤销资料绑定。
    if (!useAuthStore.getState().isLoading) onClose();
  };
  const styles = StyleSheet.create({
    section: { gap: 6 },
    title: { color: colors.text, fontSize: 16, fontWeight: '800' },
    body: { color: colors.textMuted, fontSize: 14, lineHeight: 22 },
    actions: { gap: 10 },
    button: { paddingVertical: 12 },
  });

  return (
    <AppSheet
      accessibilityLabel="暂不登录"
      closeLabel="取消"
      title="登录与同步"
      visible={visible}
      onClose={closeBeforeLogin}
      footer={
        <View style={styles.actions}>
          {visible ? (
            onMockConfirm && MOCK_LOGIN_ENABLED ? (
              <AppButton onPress={onMockConfirm} style={styles.button}>
                使用开发账号登录并同步
              </AppButton>
            ) : (
              <AppleLoginAction active={visible} source={source} onSuccess={onClose} />
            )
          ) : null}
          <AppButton disabled={authLoading} onPress={closeBeforeLogin} style={styles.button} variant="secondary">
            暂不登录
          </AppButton>
        </View>
      }
    >
      <Text style={styles.body}>
        可以先用着，想同步时再登录。登录后，这台手机上还没关联账号的记录，会和你选的账号里已有的记录合在一起。记得确认一下登录的是哪个账号。
      </Text>
      <View style={styles.section}>
        <Text style={styles.title}>上传哪些内容</Text>
        <Text style={styles.body}>下面这些记录和设置会上传到你的小提督账号。换台设备也能查看，记录还会按天汇总。</Text>
        <Text style={styles.body}>
          没填完的草稿会留在这台手机上。登录后草稿会归到你选的账号，等你点「记好了」保存，才会同步到云端。
        </Text>
        {recordKinds.map(({ title, fields }) => (
          <Text key={title} style={styles.body}>
            {title}：{describeDisclosureFields(fields)}。
          </Text>
        ))}
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>哪些记录会同步？能留多久？</Text>
        <Text style={styles.body}>
          登录时会上传待同步的记录，补上近 90
          天没同步的记录。以后新记、修改或删除，也会同步到云端。云端记录从记录日期起保留 90 天，到期后会自动清理。
        </Text>
        <Text style={styles.body}>
          这台手机也保留近 90
          天的健康记录。打开小提督时，会清理当前账号或本机资料里过期的记录。想留久一点，可以在到期前导出账号数据。
        </Text>
        <Text style={styles.body}>
          训练设置和还在用的常用小信号会继续保留。你删掉一个常用项，其他设备上也会跟着删。
        </Text>
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>好友能看到什么</Text>
        <Text style={styles.body}>
          新好友一开始看不到你的记录。你可以为每位好友单独选哪些内容给看、能看到多详细、能往回看几天。对方只能看到你选的每日汇总，老好友继续按你之前的设置查看。
        </Text>
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>退出与删除</Text>
        <Text style={styles.body}>
          只是退出登录，已经同步的记录还会留在云端。想导出数据或删除云端账号，可以去「我的」。删掉云端账号时，这台手机上的记录不会一起删掉。
        </Text>
      </View>
    </AppSheet>
  );
}
