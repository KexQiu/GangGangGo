import { AlertTriangle, Ban, CheckCircle2, CircleHelp, ShieldCheck, Stethoscope } from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { showToast } from '../../src/components/toast/AppToast';
import {
  acutePainGuidance,
  bloodTraceGuidance,
  emergencyGuidance,
  healthContentReviewedAt,
  healthSources,
  ongoingPainGuidance,
  sameDayStoolGuidance,
  tarryStoolGuidance,
  trainingDiscomfortGuidance,
  trainingEligibilityGuidance,
  trainingGoalGuidance,
  worseningPainGuidance,
} from '../../src/features/safety/healthGuidance';

import { AppCard } from '../../src/components/AppCard';
import { AppTopBar } from '../../src/components/AppTopBar';
import { PageHeader } from '../../src/components/PageHeader';
import { Screen } from '../../src/components/Screen';
import { routes } from '../../src/navigation/routes';
import { useAppTheme } from '../../src/theme/themeProvider';

type GuidanceItem = {
  body: string;
  title: string;
};

const correctTrainingItems: GuidanceItem[] = [
  { title: '正常呼吸', body: '收紧和放松时都正常呼吸，不憋气，也不向下用力。' },
  {
    title: '找到盆底肌',
    body: '想象轻轻忍住排气，感受盆底向内、向上提起。保持臀部、大腿和腹部放松。拿不准动作时，可以请盆底康复专业人员指导。',
  },
  { title: '充分放松', body: '每次收缩后完全松开，再开始下一次。如果还没放松就听到下一次提示，可以暂停。' },
  { title: '按个人情况安排', body: trainingGoalGuidance },
];

const stopTrainingItems: GuidanceItem[] = [
  { title: '开始前确认是否适合', body: trainingEligibilityGuidance },
  { title: '练习中感到疼痛或不适', body: trainingDiscomfortGuidance },
];

const emergencyItems: GuidanceItem[] = [
  { title: '大量出血、流血不止或便血伴全身不适', body: emergencyGuidance + '请他人陪同或呼叫救护车，避免自行驾车。' },
  { title: '黑色柏油样便', body: tarryStoolGuidance },
  { title: '剧烈腹痛或腹痛伴停止排便排气', body: acutePainGuidance },
];

const sameDayItems: GuidanceItem[] = [
  { title: '便色变黑或暗红，或便血伴腹泻、腹痛', body: sameDayStoolGuidance },
  { title: '腹痛突然明显加重', body: worseningPainGuidance },
];

const medicalItems: GuidanceItem[] = [
  { title: '少量血迹', body: bloodTraceGuidance },
  {
    title: '反复疼痛或排便习惯持续改变',
    body: ongoingPainGuidance + '如果排便次数或形态持续偏离平时，或伴有非刻意的体重下降，也请联系医生。',
  },
  { title: '漏便、失禁或影响生活', body: '这些情况需要专业评估。记录可以帮助描述症状，不能代替诊断。' },
];

const mistakeItems: GuidanceItem[] = [
  { title: '把练习当成疾病治疗', body: '小提督提供计时、提醒和记录，不诊断疾病，也不承诺治疗痔疮或便秘。' },
  {
    title: '为凑时间长坐或用力',
    body: '有便意时如厕，排完就起身。排不出来时避免一直坐着用力，无须等到计时器响。',
  },
  {
    title: '排尿时反复中断尿流',
    body: '不要把中断尿流当作日常训练。可先用想象忍住排气的方式找感觉，不确定时请专业人员指导。',
  },
  {
    title: '把每日记录当作健康评分',
    body: '饮水、饮食和活动分档只描述记录，不判断健康是否达标。排便频率因人而异，不必每天排便；持续改变或伴不适时应咨询医生。',
  },
];

export default function SafetyScreen() {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);

  return (
    <Screen>
      <AppTopBar fallbackHref={routes.settings} title="安全与就医说明" />

      <PageHeader subtitle="一般成人出现以下症状时，可按紧急程度寻求帮助。" title="安全与就医说明" />

      <GuidanceSection icon={AlertTriangle} items={emergencyItems} title="立即寻求急诊帮助" tone="danger" />

      <GuidanceSection icon={Stethoscope} items={sameDayItems} title="当天就医" tone="warning" />

      <GuidanceSection icon={Stethoscope} items={medicalItems} title="联系医生评估" tone="info" />

      <GuidanceSection icon={Ban} items={stopTrainingItems} title="练习前与停练时" tone="warning" />

      <GuidanceSection icon={CheckCircle2} items={correctTrainingItems} title="如何收缩与放松" tone="primary" />

      <GuidanceSection icon={CircleHelp} items={mistakeItems} title="常见误区" tone="info" />

      <AppCard style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>参考资料</Text>
        <Text style={styles.itemBody}>
          {healthContentReviewedAt} 核对。正在接受治疗或康复时，请遵循医生或康复师为你制定的方案。
        </Text>
        {healthSources.map((source) => (
          <Pressable
            accessibilityRole="link"
            key={source.url}
            onPress={() =>
              void Linking.openURL(source.url).catch(() =>
                showToast('暂时无法打开参考资料，请稍后重试。', { type: 'error' }),
              )
            }
            style={styles.sourceLink}
          >
            <Text style={styles.sourceText}>{source.title}</Text>
          </Pressable>
        ))}
      </AppCard>
    </Screen>
  );
}

type GuidanceSectionProps = {
  icon: typeof ShieldCheck;
  items: GuidanceItem[];
  title: string;
  tone: 'danger' | 'info' | 'primary' | 'warning';
};

function GuidanceSection({ icon: Icon, items, title, tone }: GuidanceSectionProps) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const toneColors = getToneColors(colors, tone);

  return (
    <AppCard style={[styles.sectionCard, { borderColor: toneColors.border }]}>
      <View style={styles.sectionHeader}>
        <View style={[styles.sectionIcon, { backgroundColor: toneColors.soft }]}>
          <Icon color={toneColors.foreground} size={21} strokeWidth={2.4} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>

      <View style={styles.itemList}>
        {items.map((item, index) => (
          <View key={item.title} style={[styles.guidanceItem, index > 0 && styles.guidanceItemSpacing]}>
            <View style={[styles.dot, { backgroundColor: toneColors.foreground }]} />
            <View style={styles.itemCopy}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemBody}>{item.body}</Text>
            </View>
          </View>
        ))}
      </View>
    </AppCard>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function getToneColors(colors: ThemeColors, tone: GuidanceSectionProps['tone']) {
  const toneMap = {
    danger: {
      border: colors.danger,
      foreground: colors.danger,
      soft: colors.dangerSoft,
    },
    info: {
      border: colors.border,
      foreground: colors.info,
      soft: colors.infoSoft,
    },
    primary: {
      border: colors.border,
      foreground: colors.primaryPressed,
      soft: colors.primarySoft,
    },
    warning: {
      border: colors.warning,
      foreground: colors.warning,
      soft: colors.warningSoft,
    },
  };

  return toneMap[tone];
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    sourceLink: { paddingVertical: 12 },
    sourceText: { color: colors.info, fontSize: 13, lineHeight: 20, textDecorationLine: 'underline' },
    sectionCard: {
      marginBottom: 14,
      padding: 18,
    },
    sectionHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      marginBottom: 14,
    },
    sectionIcon: {
      alignItems: 'center',
      borderRadius: 17,
      height: 34,
      justifyContent: 'center',
      marginRight: 12,
      width: 34,
    },
    sectionTitle: {
      color: colors.text,
      flex: 1,
      fontSize: 17,
      fontWeight: '800',
    },
    itemList: {
      gap: 13,
    },
    guidanceItem: {
      alignItems: 'flex-start',
      flexDirection: 'row',
    },
    guidanceItemSpacing: {
      borderTopColor: colors.border,
      borderTopWidth: 1,
      paddingTop: 13,
    },
    dot: {
      borderRadius: 4,
      height: 8,
      marginRight: 12,
      marginTop: 6,
      width: 8,
    },
    itemCopy: {
      flex: 1,
    },
    itemTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '800',
      marginBottom: 4,
    },
    itemBody: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '500',
      lineHeight: 19,
    },
  });
}
