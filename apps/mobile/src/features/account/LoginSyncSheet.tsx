import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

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
  const [showFields, setShowFields] = useState(false);
  const FieldsIcon = showFields ? ChevronUp : ChevronDown;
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
    disclosure: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 44 },
    disclosureText: { color: colors.primaryPressed, fontSize: 14, fontWeight: '700' },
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
              <AppButton disabled={authLoading} onPress={onMockConfirm} style={styles.button}>
                {authLoading ? '正在登录…' : '使用开发账号登录并同步'}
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
        你可以继续只在手机上记。选择登录后，这台手机上还没关联账号的记录，会合并到你选的账号里。
      </Text>
      <View style={styles.section}>
        <Text style={styles.title}>哪些内容会同步？</Text>
        <Text style={styles.body}>
          训练、打卡和蹲会儿的完整记录都会上传，包括便血、不适和自己写的小信号。换台设备登录同一账号，也能查看记录和每日汇总。
        </Text>
        <Text style={styles.body}>没填完的草稿会归到这个账号，仍留在这台手机上。点「记好了」才会上传。</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showFields }}
          onPress={() => setShowFields(!showFields)}
          style={styles.disclosure}
        >
          <Text style={styles.disclosureText}>{showFields ? '收起同步明细' : '查看每项同步的内容'}</Text>
          <FieldsIcon size={16} color={colors.primaryPressed} />
        </Pressable>
        {showFields &&
          recordKinds.map(({ title, fields }) => (
            <Text key={title} style={styles.body}>
              <Text style={{ fontWeight: '700' }}>{title}</Text>
              {' · '}
              {describeDisclosureFields(fields)}。
            </Text>
          ))}
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>能留多久？</Text>
        <Text style={styles.body}>
          手机和云端都保留最近 90 天的健康记录。登录时会补传这段时间的记录，以后新增、修改和删除也会同步。
        </Text>
        <Text style={styles.body}>
          云端会清理到期记录，手机在打开小提督时清理。想留久一点，可以在到期前去「我的」导出账号数据。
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
