/**
 * Bilingual (English / Hindi) content: Appendix A.1 questionnaire bank, age-banded guided
 * activities (Table 1.2) and status copy. Status copy is deliberately non-alarmist and never
 * names a diagnosis (Section 6.1).
 */
export const BRACKETS = ['0-3M', '3-6M', '6-9M', '9-12M'];

export const BRACKET_LABEL = {
  '0-3M': { en: '0–3 months · writhing phase', hi: '0–3 माह · शुरुआती हलचल' },
  '3-6M': { en: '3–6 months · fidgety window', hi: '3–6 माह · फिजेटी गतिविधि' },
  '6-9M': { en: '6–9 months · sitting & babbling', hi: '6–9 माह · बैठना और बड़बड़ाना' },
  '9-12M': { en: '9–12 months · pre-walking & first words', hi: '9–12 माह · चलने से पहले व पहले शब्द' },
};

export const ACTIVITIES = {
  '0-3M': {
    en: ['Lay your baby on their back on a plain, light-coloured mat.', 'Keep arms and legs uncovered — no blanket or swaddle.', 'Talk softly and slowly move a bright toy from one side to the other above their face.', 'Pause and let your baby coo back.'],
    hi: ['बच्चे को पीठ के बल एक सादी, हल्के रंग की चटाई पर लिटाएँ।', 'हाथ-पैर खुले रखें — कोई कंबल या कपड़ा न हो।', 'धीरे से बात करें और एक चमकीला खिलौना चेहरे के ऊपर एक ओर से दूसरी ओर ले जाएँ।', 'रुकें और बच्चे को जवाब में आवाज़ निकालने दें।'],
  },
  '3-6M': {
    en: ['Baby on their back, awake and calm, whole body in view.', 'Hold a rattle above them and move it slowly in a wide arc.', 'Play a short peek-a-boo game facing the camera.', 'Leave pauses so your baby can squeal, laugh or babble back.'],
    hi: ['बच्चा पीठ के बल, जागा हुआ और शांत हो, पूरा शरीर दिखे।', 'झुनझुना ऊपर पकड़ें और धीरे-धीरे बड़ा चाप बनाते हुए घुमाएँ।', 'कैमरे की ओर मुँह करके छोटा-सा "झाँकी" (peek-a-boo) खेल खेलें।', 'बीच में रुकें ताकि बच्चा हँसे, चहके या बड़बड़ाए।'],
  },
  '6-9M': {
    en: ['Sit your baby on the mat (support if needed) facing the camera.', 'Offer a toy to one hand, then the other, so they pass it across.', 'Point to a toy and say their name — see if they look.', 'Say "ba-ba", "da-da" and wait for them to babble back.'],
    hi: ['बच्चे को चटाई पर कैमरे की ओर मुँह करके बैठाएँ (ज़रूरत हो तो सहारा दें)।', 'एक हाथ में खिलौना दें, फिर दूसरे में, ताकि वह उसे बदल सके।', 'किसी खिलौने की ओर इशारा करें और नाम पुकारें — देखें कि वह देखता है या नहीं।', '"बा-बा", "दा-दा" बोलें और जवाब का इंतज़ार करें।'],
  },
  '9-12M': {
    en: ['Let your baby crawl or stand holding furniture, whole body in view.', 'Roll a ball or hide a toy under a cloth.', 'Point at something and check whether they look and look back at you.', 'Ask a simple request ("give me") and talk back and forth.'],
    hi: ['बच्चे को रेंगने या फ़र्नीचर पकड़कर खड़े होने दें, पूरा शरीर दिखे।', 'गेंद लुढ़काएँ या कपड़े के नीचे खिलौना छिपाएँ।', 'किसी चीज़ की ओर इशारा करें और देखें कि वह देखकर फिर आपकी ओर देखता है या नहीं।', 'सरल बात कहें ("मुझे दो") और बातचीत करें।'],
  },
};

const Q = (id, domain, en, hi) => ({ id, domain, en, hi });

export const QUESTIONS = {
  '0-3M': [
    Q('Q_0_3_M1', 'motor', 'Does your baby move both arms and both legs equally well when lying on their back?', 'क्या पीठ के बल लेटे हुए बच्चा दोनों हाथ और दोनों पैर बराबर अच्छी तरह हिलाता है?'),
    Q('Q_0_3_M2', 'motor', 'Does your baby briefly lift and hold their head up when placed on their tummy?', 'क्या पेट के बल लिटाने पर बच्चा थोड़ी देर सिर उठाकर रखता है?'),
    Q('Q_0_3_V1', 'visual', 'Does your baby look directly at your face and follow a moving toy across the middle?', 'क्या बच्चा सीधे आपके चेहरे को देखता है और बीच से गुज़रते खिलौने को आँखों से फॉलो करता है?'),
    Q('Q_0_3_V2', 'visual', 'Does your baby calm down or smile when seeing a familiar face?', 'क्या जाना-पहचाना चेहरा देखकर बच्चा शांत होता है या मुस्कुराता है?'),
    Q('Q_0_3_A1', 'vocal', 'Does your baby make soft cooing sounds (like "ah-ah" or "oo-oo") when content?', 'क्या खुश होने पर बच्चा "आ-आ" या "ऊ-ऊ" जैसी कोमल आवाज़ें निकालता है?'),
    Q('Q_0_3_A2', 'vocal', 'Does your baby vary their cry or make sounds in response to soothing speech?', 'क्या प्यार से बात करने पर बच्चा रोने का स्वर बदलता है या आवाज़ निकालता है?'),
  ],
  '3-6M': [
    Q('Q_3_6_M1', 'motor', 'Does your baby show smooth, continuous wriggly wrist and ankle movements when awake on their back?', 'क्या जागते समय पीठ के बल बच्चा कलाइयों व टखनों को लगातार, सहज रूप से हिलाता है?'),
    Q('Q_3_6_M2', 'motor', 'Does your baby push up on forearms during tummy time and bring both hands together?', 'क्या पेट के बल बच्चा कोहनियों पर उठता है और दोनों हाथ बीच में मिलाता है?'),
    Q('Q_3_6_V1', 'visual', 'Does your baby smoothly follow a rattle or bright object all the way from side to side?', 'क्या बच्चा झुनझुने या चमकीली चीज़ को एक तरफ़ से दूसरी तरफ़ तक सहजता से देखता है?'),
    Q('Q_3_6_V2', 'visual', 'Does your baby keep eye contact during games like peek-a-boo?', 'क्या "झाँकी" जैसे खेल में बच्चा आँख से आँख मिलाए रखता है?'),
    Q('Q_3_6_A1', 'vocal', 'Does your baby laugh, squeal or blow raspberries?', 'क्या बच्चा हँसता, चहकता या होंठों से "फुर्र" आवाज़ करता है?'),
    Q('Q_3_6_A2', 'vocal', 'Does your baby "take turns" — making sounds back when you pause?', 'क्या आपके रुकने पर बच्चा जवाब में आवाज़ निकालता है?'),
  ],
  '6-9M': [
    Q('Q_6_9_M1', 'motor', 'Does your baby sit steadily without support and reach with either hand for toys?', 'क्या बच्चा बिना सहारे स्थिर बैठता है और किसी भी हाथ से खिलौने की ओर पहुँचता है?'),
    Q('Q_6_9_M2', 'motor', 'Does your baby pass objects from one hand to the other?', 'क्या बच्चा चीज़ें एक हाथ से दूसरे हाथ में बदलता है?'),
    Q('Q_6_9_V1', 'visual', 'Does your baby look toward an object when you point and call their name?', 'क्या इशारा करके नाम पुकारने पर बच्चा उस चीज़ की ओर देखता है?'),
    Q('Q_6_9_V2', 'visual', 'Does your baby look back and forth between a toy and your face while playing?', 'क्या खेलते समय बच्चा खिलौने और आपके चेहरे के बीच बारी-बारी से देखता है?'),
    Q('Q_6_9_A1', 'vocal', 'Does your baby babble repeated syllables like "ba-ba-ba", "da-da", "ma-ma"?', 'क्या बच्चा "बा-बा-बा", "दा-दा", "मा-मा" जैसे दोहराए अक्षर बोलता है?'),
    Q('Q_6_9_A2', 'vocal', 'Does your baby use sounds (not crying) to get attention or show excitement?', 'क्या बच्चा ध्यान खींचने या खुशी जताने के लिए (रोए बिना) आवाज़ें निकालता है?'),
  ],
  '9-12M': [
    Q('Q_9_12_M1', 'motor', 'Does your baby crawl on hands and knees or pull up to stand holding furniture?', 'क्या बच्चा हाथ-घुटनों पर रेंगता है या फ़र्नीचर पकड़कर खड़ा होता है?'),
    Q('Q_9_12_M2', 'motor', 'Does your baby pick up small items with thumb and index finger?', 'क्या बच्चा अंगूठे और पहली उँगली से छोटी चीज़ें उठाता है?'),
    Q('Q_9_12_V1', 'visual', 'Does your baby point at things and look back to check you are watching?', 'क्या बच्चा चीज़ों की ओर इशारा करके आपको देखता है कि आप देख रहे हैं?'),
    Q('Q_9_12_V2', 'visual', 'Does your baby search for a toy that rolls out of sight or goes under a cloth?', 'क्या नज़र से ओझल या कपड़े के नीचे गए खिलौने को बच्चा ढूँढता है?'),
    Q('Q_9_12_A1', 'vocal', 'Does your baby string different syllables together ("ba-da-ga") or say 1–2 words?', 'क्या बच्चा अलग-अलग अक्षर जोड़कर ("बा-दा-गा") बोलता है या 1–2 शब्द कहता है?'),
    Q('Q_9_12_A2', 'vocal', 'Does your baby copy the tune of speech and respond to simple requests?', 'क्या बच्चा बोलने के लहजे की नकल करता है और सरल बातों का जवाब देता है?'),
  ],
};

export const ANSWERS = [
  { v: 0, en: 'Not yet', hi: 'अभी नहीं' },
  { v: 1, en: 'Sometimes', hi: 'कभी-कभी' },
  { v: 2, en: 'Consistently', hi: 'लगातार' },
];

export const DOMAIN_LABEL = {
  motor: { en: 'Motor control', hi: 'गतिविधि नियंत्रण', icon: '🤸' },
  visual: { en: 'Visual attention', hi: 'दृश्य ध्यान', icon: '👀' },
  vocal: { en: 'Early vocalization', hi: 'प्रारंभिक आवाज़', icon: '🗣️' },
};

export const STATUS = {
  improving: { en: 'Improving', hi: 'सुधार हो रहा है', tone: 'good',
    msgEn: 'Steady week-on-week progress. Keep up the play activities.', msgHi: 'हर हफ़्ते लगातार प्रगति। खेल-गतिविधियाँ जारी रखें।' },
  stable: { en: 'On track', hi: 'सही दिशा में', tone: 'calm',
    msgEn: 'Development looks steady. Record again next week.', msgHi: 'विकास स्थिर दिखता है। अगले हफ़्ते फिर रिकॉर्ड करें।' },
  watch: { en: 'Watch', hi: 'ध्यान दें', tone: 'watch',
    msgEn: 'The latest scores dipped. One off-day (sleepy, teething, unwell) is common — please record again in a few days.',
    msgHi: 'हाल के अंक थोड़े कम हुए। एक दिन ऐसा होना (नींद, दाँत, बीमारी) आम है — कुछ दिनों में फिर रिकॉर्ड करें।' },
  alert: { en: 'Discuss with a doctor', hi: 'डॉक्टर से बात करें', tone: 'alert',
    msgEn: 'Scores have declined across several weeks. This is not a diagnosis, but it is worth showing this report to your pediatrician or Anganwadi/ASHA worker.',
    msgHi: 'कई हफ़्तों से अंक घट रहे हैं। यह निदान नहीं है, लेकिन यह रिपोर्ट अपने बाल-रोग डॉक्टर या आँगनवाड़ी/आशा कार्यकर्ता को दिखाना अच्छा रहेगा।' },
  baseline: { en: 'Building baseline', hi: 'आधार बन रहा है', tone: 'muted',
    msgEn: 'Trends appear after 3 weekly sessions.', msgHi: '3 साप्ताहिक सत्रों के बाद रुझान दिखेगा।' },
  spacing: { en: 'Sessions too close', hi: 'सत्र बहुत पास', tone: 'muted',
    msgEn: 'Record about one week apart for a meaningful trend.', msgHi: 'सही रुझान के लिए लगभग एक हफ़्ते के अंतर पर रिकॉर्ड करें।' },
  ok: { en: 'On track', hi: 'सही दिशा में', tone: 'calm', msgEn: '', msgHi: '' },
};

export const DISCLAIMER = {
  en: 'Ankur is a developmental surveillance aid, not a diagnostic tool. It never diagnoses autism, cerebral palsy or any condition. Always consult a qualified pediatrician about concerns.',
  hi: 'अंकुर विकास-निगरानी का साधन है, निदान का नहीं। यह ऑटिज़्म, सेरेब्रल पाल्सी या किसी बीमारी का निदान नहीं करता। किसी भी चिंता पर योग्य बाल-रोग विशेषज्ञ से सलाह लें।',
};
