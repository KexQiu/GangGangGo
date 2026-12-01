// 适用范围、参考来源和复核记录见 docs/health-content.md。
export const healthContentReviewedAt = '2026-12-01';

export const emergencyGuidance =
  '便血量大（例如有大血块）、流血不止，或便血伴头晕、晕厥、明显虚弱或剧烈腹痛，请立即去急诊或呼叫当地急救。';

export const tarryStoolGuidance =
  '大便发黑、黏稠像柏油，可能是消化道出血，请立即去急诊。若伴头晕或晕厥，请呼叫当地急救。';
export const sameDayStoolGuidance = '如无上述急诊信号，但新出现黑便、暗红色便、血性腹泻或腹痛伴便血，请当天就医。';
export const bloodTraceGuidance =
  '即使只有厕纸上的少量血迹，也请联系医生查明原因。反复出现时请尽快就诊，别自行认定是痔疮。';

export const acutePainGuidance = '腹痛剧烈，或腹痛时完全不能排便也不能排气，请立即去急诊。';
export const worseningPainGuidance = '原有腹痛突然明显加重，即使还没到剧痛的程度，也请当天就医。';
export const ongoingPainGuidance = '如果疼痛持续或反复出现，请尽快联系医生评估。';

export const trainingEligibilityGuidance =
  '菊花抬练习盆底肌的收缩与放松。如果平时就有盆底疼痛、排尿或排便困难，或已知盆底肌过紧，请先咨询医生或盆底康复专业人员。孕期、产后和术后按个人情况及专业建议安排。';

export const trainingSafetyGuidance =
  '保持自然呼吸，轻轻向内、向上提起盆底，然后完全放松。避免夹臀、刻意收腹或向下用力。出现疼痛或其他不适就停下。';

export const trainingDiscomfortGuidance =
  '先停止练习，充分放松。如果练习时出现疼痛，或不适持续、反复出现，请在再次练习前咨询医生或盆底康复专业人员。';

export const trainingGoalGuidance =
  '每天的记录目标默认关着，想用时可以自己设。它只用来记数。怎么练、练几次，按自己的情况或专业建议来，不用为了凑数加练。';

export const stoolColorContext = '绿色也可以是正常便色，食物和铁剂等药物都可能改变颜色。';
export const stoolColorGuidance = stoolColorContext + tarryStoolGuidance + sameDayStoolGuidance;

export const healthSources = [
  { title: 'NHS · 便血与就医时机', url: 'https://www.nhs.uk/symptoms/bleeding-from-the-bottom-rectal-bleeding/' },
  { title: 'NHS · 腹痛的急诊信号', url: 'https://www.nhs.uk/symptoms/stomach-ache/' },
  {
    title: '妙佑医疗国际 · 便血时何时去急诊',
    url: 'https://www.mayoclinic.org/zh-hans/symptoms/rectal-bleeding/basics/causes/sym-20050740',
  },
  {
    title: '妙佑医疗国际 · 黑色柏油样便与消化道出血',
    url: 'https://www.mayoclinic.org/zh-hans/diseases-conditions/gastrointestinal-bleeding/symptoms-causes/syc-20372729',
  },
  {
    title: '妙佑医疗国际 · 大便颜色与食物、药物的关系',
    url: 'https://www.mayoclinic.org/zh-hans/diseases-conditions/diarrhea/expert-answers/stool-color/faq-20058080',
  },
  {
    title: 'NIDDK · 盆底肌练习方法',
    url: 'https://www.niddk.nih.gov/health-information/urologic-diseases/kegel-exercises',
  },
  {
    title: '普利茅斯大学医院 · 盆底放松与排空困难',
    url: 'https://www.plymouthhospitals.nhs.uk/display-pil/pil-pelvic-floor-relaxation-5338/',
  },
  {
    title: '克利夫兰诊所 · 练习时出现疼痛',
    url: 'https://my.clevelandclinic.org/health/articles/14611-kegel-exercises',
  },
  { title: '中国居民膳食指南 · 饮水参考量', url: 'https://dg.cnsoc.org/article/04/wDCyy7cWSJCN6pwKHOo5Dw.html' },
  {
    title: '世界卫生组织 · 身体活动与久坐',
    url: 'https://www.who.int/zh/news-room/fact-sheets/detail/physical-activity',
  },
  { title: '萨塞克斯大学医院 · 排便频率的个体差异', url: 'https://www.uhsussex.nhs.uk/resources/constipation-ed/' },
  {
    title: 'NIDDK · 如厕久坐与持续用力',
    url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/hemorrhoids/symptoms-causes',
  },
  {
    title: 'NIDDK · 膳食纤维的食物来源',
    url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/eating-diet-nutrition',
  },
];
