import { UI_TRANSLATIONS } from './uiTranslations.ts';
import { EXTRA_UI_TRANSLATIONS } from './extraUiTranslations.ts';

export type Language = 'en' | 'kn' | 'hi' | 'mr' | 'ta' | 'te' | 'ml' | 'es' | 'fr';

export const SUPPORTED_LANGUAGES: Array<{ code: Language; label: string; nativeLabel: string }> = [
  { code: 'en', label: 'English (Default)', nativeLabel: 'English' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
];

export const LANGUAGE_CODES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export const TRANSLATIONS: Record<Language, Record<string, string>> = {
  en: {
    brand: 'BloomGuard AI',
    tagline: 'Detect Before They Drop.',
    tabScan: 'Scan Flower',
    tabFarms: 'My Farms',
    tabInvestigate: 'Flower Drop & Voice',
    tabWeather: 'Weather & Map',
    tabFollowups: 'Reminders & Guide',
    tabAgronomist: 'Expert Desk',
    heroTitle: 'Check Your Flower Health in Seconds',
    heroSubtitle:
      'Take a clear photo of your flower or bud to spot early stress, get live frost and humidity alerts, and follow safe farm steps.',
    ctaScan: 'Take / Upload Flower Photo',
    ctaInvestigate: 'Check Flower Drop',
    captureGuideTitle: 'Quick Photo Tips',
    captureTip1: 'Stand with the sun behind you so the flower is clearly lit.',
    captureTip2: 'Hold your phone 15–25 cm from the flower and tap to focus.',
    captureTip3: 'Keep fingers away from petals and buds.',
    captureTip4: 'Take one cluster photo and one close-up if possible.',
    lowDataMode: 'Low-Data Mode (Saves mobile data)',
    listenGuidance: 'Listen to Guidance',
    frostAlertTitle: 'Frost Risk Warning',
    humidityAlertTitle: 'High Humidity Risk Warning',
    weatherNormalTitle: 'Weather Conditions Normal for Flowering',
    useCurrentLocation: 'Use My Current Location',
    quickStartTour: 'Quick Start Tour',
  },
  kn: {
    brand: 'BloomGuard AI',
    tagline: 'ಹೂವು ಉದುರುವ ಮುನ್ನವೇ ಪತ್ತೆಹಚ್ಚಿ.',
    tabScan: 'ಹೂವು ಸ್ಕ್ಯಾನ್',
    tabFarms: 'ನನ್ನ ತೋಟ',
    tabInvestigate: 'ತನಿಖೆ ಮತ್ತು ಧ್ವನಿ',
    tabWeather: 'ಹವಾಮಾನ ಮತ್ತು ನಕ್ಷೆ',
    tabFollowups: 'ನೆನಪುಗಳು ಮತ್ತು ಮಾರ್ಗದರ್ಶಿ',
    tabAgronomist: 'ತಜ್ಞರ ವಿಭಾಗ',
    heroTitle: 'ಕೆಲವೇ ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಹೂವಿನ ಆರೋಗ್ಯ ಪರಿಶೀಲಿಸಿ',
    heroSubtitle:
      'ಹೂವು ಅಥವಾ ಮೊಗ್ಗಿನ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆದು ಆರಂಭಿಕ ಲಕ್ಷಣಗಳನ್ನು ಗುರುತಿಸಿ, ಮಂಜು ಮತ್ತು ತೇವಾಂಶ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪಡೆಯಿರಿ.',
    ctaScan: 'ಹೂವಿನ ಫೋಟೋ ತೆಗೆಯಿರಿ',
    ctaInvestigate: 'ಹೂವು ಉದುರುವಿಕೆ ಪರಿಶೀಲಿಸಿ',
    captureGuideTitle: 'ಫೋಟೋ ತೆಗೆಯುವ ಸುಲಭ ಸಲಹೆಗಳು',
    captureTip1: 'ಬೆಳಕು ನಿಮ್ಮ ಹಿಂಭಾಗದಿಂದ ಬರುವಂತೆ ನಿಂತು ಫೋಟೋ ತೆಗೆಯಿರಿ.',
    captureTip2: 'ಹೂವಿನಿಂದ 15–25 ಸೆಂ.ಮೀ. ದೂರದಲ್ಲಿ ಫೋನ್ ಸ್ಥಿರವಾಗಿ ಹಿಡಿಯಿರಿ.',
    captureTip3: 'ಬೆರಳುಗಳಿಂದ ಹೂವು ಅಥವಾ ಮೊಗ್ಗನ್ನು ಮುಚ್ಚಬೇಡಿ.',
    captureTip4: 'ಪೂರ್ಣ ಗೊಂಚಲು ಮತ್ತು ಹತ್ತಿರದ ಚಿತ್ರ ತೆಗೆಯಿರಿ.',
    lowDataMode: 'ಕಡಿಮೆ ಡೇಟಾ ಮೋಡ್',
    listenGuidance: 'ಧ್ವನಿ ಮಾರ್ಗದರ್ಶಿ ಕೇಳಿ',
    frostAlertTitle: 'ಹಿಮ / ಚಳಿ ಅಪಾಯದ ಎಚ್ಚರಿಕೆ',
    humidityAlertTitle: 'ಹೆಚ್ಚು ತೇವಾಂಶದ ಎಚ್ಚರಿಕೆ',
    weatherNormalTitle: 'ಹೂವು ಬಿಡುವಿಕೆಗೆ ಹವಾಮಾನ ಸಾಮಾನ್ಯವಾಗಿದೆ',
    useCurrentLocation: 'ನನ್ನ ಪ್ರಸ್ತುತ ಸ್ಥಳ ಬಳಸಿ',
    quickStartTour: 'ತ್ವರಿತ ಮಾರ್ಗದರ್ಶಿ',
  },
  hi: {
    brand: 'BloomGuard AI',
    tagline: 'फूल झड़ने से पहले पहचानें।',
    tabScan: 'फूल स्कैन',
    tabFarms: 'मेरे खेत',
    tabInvestigate: 'फूल झड़ना व आवाज़',
    tabWeather: 'मौसम व नक्शा',
    tabFollowups: 'रिमाइंडर व गाइड',
    tabAgronomist: 'कृषि विशेषज्ञ',
    heroTitle: 'कुछ ही सेकंड में अपने फूलों की सेहत जांचें',
    heroSubtitle:
      'फूल या कली की साफ फोटो लें, शुरुआती लक्षण पहचानें, और अपने स्थान के अनुसार पाला व नमी की लाइव चेतावनी पाएं।',
    ctaScan: 'फूल की फोटो लें / अपलोड करें',
    ctaInvestigate: 'फूल झड़ने की जांच करें',
    captureGuideTitle: 'अच्छी फोटो लेने के आसान टिप्स',
    captureTip1: 'सूरज की रोशनी आपकी पीठ के पीछे रखें ताकि फूल साफ दिखे।',
    captureTip2: 'फूल से 15–25 सेमी दूर फोन रखकर फोकस करें।',
    captureTip3: 'पंखुड़ियों या कलियों को उंगलियों से न ढकें।',
    captureTip4: 'एक पूरे गुच्छे की और एक पास से फोटो लें।',
    lowDataMode: 'लो-डेटा मोड (मोबाइल डेटा बचाएं)',
    listenGuidance: 'आवाज़ में सलाह सुनें',
    frostAlertTitle: 'पाला / ठंड की चेतावनी',
    humidityAlertTitle: 'अधिक नमी की चेतावनी',
    weatherNormalTitle: 'फूलों के लिए मौसम सामान्य है',
    useCurrentLocation: 'मेरा वर्तमान स्थान उपयोग करें',
    quickStartTour: 'क्विक स्टार्ट गाइड',
  },
  mr: {
    brand: 'BloomGuard AI',
    tagline: 'फुले गळण्यापूर्वीच ओळखा.',
    tabScan: 'फूल स्कॅन',
    tabFarms: 'माझी शेती',
    tabInvestigate: 'फूलगळ व आवाज',
    tabWeather: 'हवामान व नकाशा',
    tabFollowups: 'आठवणी व माहिती',
    tabAgronomist: 'तज्ज्ञ विभाग',
    heroTitle: 'काही सेकंदांत फुलांचे आरोग्य तपासा',
    heroSubtitle:
      'फुलाचा किंवा कळीचा स्पष्ट फोटो घ्या, सुरुवातीची लक्षणे ओळखा आणि आपल्या ठिकाणावरील दव व आर्द्रतेचे थेट अलर्ट मिळवा.',
    ctaScan: 'फुलाचा फोटो घ्या / अपलोड करा',
    ctaInvestigate: 'फूलगळ तपासा',
    captureGuideTitle: 'फोटो काढण्याच्या सोप्या टिप्स',
    captureTip1: 'ऊन तुमच्या पाठीमागे राहील असे उभे राहून फोटो घ्या.',
    captureTip2: 'फुलापासून 15–25 सेमी अंतरावर फोन स्थिर धरा.',
    captureTip3: 'पाकळ्या किंवा कळ्या बोटांनी झाकू नका.',
    captureTip4: 'संपूर्ण गुच्छाचा आणि जवळचा एक फोटो घ्या.',
    lowDataMode: 'लो-डेटा मोड (डेटा वाचवा)',
    listenGuidance: 'माहिती ऐका',
    frostAlertTitle: 'दव / थंडीचा इशारा',
    humidityAlertTitle: 'जास्त आर्द्रतेचा इशारा',
    weatherNormalTitle: 'फुलांसाठी हवामान सामान्य आहे',
    useCurrentLocation: 'माझे सध्याचे ठिकाण वापरा',
    quickStartTour: 'त्वरित मार्गदर्शक',
  },
  ta: {
    brand: 'BloomGuard AI',
    tagline: 'பூக்கள் உதிரும் முன் கண்டறியுங்கள்.',
    tabScan: 'பூ ஸ்கேன்',
    tabFarms: 'என் பண்ணை',
    tabInvestigate: 'ஆய்வு & குரல்',
    tabWeather: 'வானிலை & வரைபடம்',
    tabFollowups: 'நினைவூட்டல் & வழிகாட்டி',
    tabAgronomist: 'நிபுணர் பிரிவு',
    heroTitle: 'நொடிகளில் உங்கள் பூக்களின் ஆரோக்கியத்தை சரிபார்க்கவும்',
    heroSubtitle:
      'பூ அல்லது மொட்டின் தெளிவான புகைப்படத்தை எடுத்து ஆரம்ப அறிகுறிகளையும் உறைபனி மற்றும் ஈரப்பத எச்சரிக்கைகளையும் பெறுங்கள்.',
    ctaScan: 'பூ புகைப்படம் எடுக்கவும்',
    ctaInvestigate: 'பூ உதிர்வை ஆய்வு செய்க',
    captureGuideTitle: 'எளிய புகைப்பட குறிப்புகள்',
    captureTip1: 'சூரிய ஒளி உங்கள் பின்புறம் இருக்கும்படி நின்று படம் எடுக்கவும்.',
    captureTip2: 'பூவிலிருந்து 15–25 செ.மீ தூரத்தில் போனை நிலையாக பிடிக்கவும்.',
    captureTip3: 'விரல்களால் இதழ்களை மறைக்க வேண்டாம்.',
    captureTip4: 'முழு கொத்து மற்றும் நெருக்கமான படம் எடுக்கவும்.',
    lowDataMode: 'குறைந்த டேட்டா முறை',
    listenGuidance: 'வழிகாட்டுதலைக் கேளுங்கள்',
    frostAlertTitle: 'உறைபனி அபாய எச்சரிக்கை',
    humidityAlertTitle: 'அதிக ஈரப்பத எச்சரிக்கை',
    weatherNormalTitle: 'பூக்கும் நிலைக்கு வானிலை சீராக உள்ளது',
    useCurrentLocation: 'என் தற்போதைய இடத்தைப் பயன்படுத்து',
    quickStartTour: 'விரைவு வழிகாட்டி',
  },
  te: {
    brand: 'BloomGuard AI',
    tagline: 'పూలు రాలకముందే గుర్తించండి.',
    tabScan: 'పూల స్కాన్',
    tabFarms: 'నా పొలాలు',
    tabInvestigate: 'తనిఖీ & వాయిస్',
    tabWeather: 'వాతావరణం & మ్యాప్',
    tabFollowups: 'రిమైండర్లు & గైడ్',
    tabAgronomist: 'నిపుణుల విభాగం',
    heroTitle: 'సెకన్లలో మీ పూల ఆరోగ్యాన్ని తనిఖీ చేయండి',
    heroSubtitle:
      'పూవు లేదా మొగ్గ యొక్క స్పష్టమైన ఫోటో తీసి ప్రారంభ లక్షణాలను గుర్తించండి మరియు మంచు, తేమ హెచ్చరికలను పొందండి.',
    ctaScan: 'పూల ఫోటో తీయండి / అప్‌లోడ్ చేయండి',
    ctaInvestigate: 'పూత రాలడం తనిఖీ చేయండి',
    captureGuideTitle: 'సులభమైన ఫోటో చిట్కాలు',
    captureTip1: 'సూర్యరశ్మి మీ వెనుక ఉండేలా నిలబడి ఫోటో తీయండి.',
    captureTip2: 'పూవు నుండి 15–25 సెం.మీ. దూరంలో ఫోన్‌ను స్థిరంగా ఉంచండి.',
    captureTip3: 'వేళ్లతో రేకులను కప్పవద్దు.',
    captureTip4: 'మొత్తం గుత్తి మరియు దగ్గరి ఫోటో తీయండి.',
    lowDataMode: 'లో-డేటా మోడ్',
    listenGuidance: 'సలహాను వినండి',
    frostAlertTitle: 'మంచు / చలి ప్రమాద హెచ్చరిక',
    humidityAlertTitle: 'అధిక తేమ ప్రమాద హెచ్చరిక',
    weatherNormalTitle: 'పూతకు వాతావరణం సాధారణంగా ఉంది',
    useCurrentLocation: 'నా ప్రస్తుత స్థానాన్ని ఉపయోగించండి',
    quickStartTour: 'త్వరిత గైడ్',
  },
  ml: {
    brand: 'BloomGuard AI',
    tagline: 'പൂക്കൾ കൊഴിയും മുൻപ് കണ്ടെത്തൂ.',
    tabScan: 'പൂവ് സ്കാൻ',
    tabFarms: 'എന്റെ കൃഷിയിടം',
    tabInvestigate: 'പരിശോധന & ശബ്ദം',
    tabWeather: 'കാലാവസ്ഥ & മാപ്പ്',
    tabFollowups: 'ഓർമ്മപ്പെടുത്തൽ & ഗൈഡ്',
    tabAgronomist: 'വിദഗ്ധ വിഭാഗം',
    heroTitle: 'നിമിഷങ്ങൾക്കകം പൂക്കളുടെ ആരോഗ്യം പരിശോധിക്കൂ',
    heroSubtitle:
      'പൂവിന്റെയോ മൊട്ടിന്റെയോ വ്യക്തമായ ഫോട്ടോ എടുത്ത് പ്രാരംഭ ലക്ഷണങ്ങളും തണുപ്പ്, ഈർപ്പം മുന്നറിയിപ്പുകളും നേടൂ.',
    ctaScan: 'പൂവിന്റെ ഫോട്ടോ എടുക്കൂ',
    ctaInvestigate: 'പൂകൊഴിച്ചിൽ പരിശോധിക്കൂ',
    captureGuideTitle: 'ഫോട്ടോ എടുക്കാനുള്ള എളുപ്പവഴികൾ',
    captureTip1: 'വെളിച്ചം നിങ്ങളുടെ പിന്നിൽ നിന്നായിരിക്കാൻ ശ്രദ്ധിക്കുക.',
    captureTip2: 'പൂവിൽ നിന്ന് 15–25 സെ.മീ അകലെ ഫോൺ സ്ഥിരമായി പിടിക്കുക.',
    captureTip3: 'വിരലുകൾ കൊണ്ട് ഇതളുകൾ മറയ്ക്കരുത്.',
    captureTip4: 'പൂങ്കുലയുടെയും അടുത്തുള്ളതും ഫോട്ടോ എടുക്കുക.',
    lowDataMode: 'ലോ-ഡാറ്റ മോഡ്',
    listenGuidance: 'നിർദ്ദേശം കേൾക്കുക',
    frostAlertTitle: 'തണുപ്പ് / മഞ്ഞ് മുന്നറിയിപ്പ്',
    humidityAlertTitle: 'ഉയർന്ന ഈർപ്പം മുന്നറിയിപ്പ്',
    weatherNormalTitle: 'പൂക്കൾക്ക് അനുകൂലമായ സാധാരണ കാലാവസ്ഥ',
    useCurrentLocation: 'എന്റെ ഇപ്പോഴത്തെ സ്ഥലം ഉപയോഗിക്കുക',
    quickStartTour: 'ക്വിക്ക് സ്റ്റാർട്ട് ഗൈഡ്',
  },
  es: {
    brand: 'BloomGuard AI',
    tagline: 'Detecta antes de que caigan.',
    tabScan: 'Escanear Flor',
    tabFarms: 'Mis Cultivos',
    tabInvestigate: 'Caída y Voz',
    tabWeather: 'Clima y Mapa',
    tabFollowups: 'Recordatorios',
    tabAgronomist: 'Agrónomos',
    heroTitle: 'Revisa la Salud de tus Flores en Segundos',
    heroSubtitle:
      'Toma una foto clara de la flor o brote para detectar estrés temprano y recibir alertas en tiempo real de heladas o alta humedad.',
    ctaScan: 'Tomar / Subir Foto de Flor',
    ctaInvestigate: 'Investigar Caída de Flor',
    captureGuideTitle: 'Consejos Rápidos de Foto',
    captureTip1: 'Colócate con el sol a tu espalda para iluminar bien la flor.',
    captureTip2: 'Mantén el teléfono a 15–25 cm y toca para enfocar.',
    captureTip3: 'No cubras pétalos ni brotes con los dedos.',
    captureTip4: 'Toma una foto del racimo completo y un primer plano.',
    lowDataMode: 'Modo Bajo Consumo de Datos',
    listenGuidance: 'Escuchar Guía',
    frostAlertTitle: 'Alerta de Riesgo de Helada',
    humidityAlertTitle: 'Alerta de Alta Humedad',
    weatherNormalTitle: 'Condiciones Climáticas Normales',
    useCurrentLocation: 'Usar Mi Ubicación Actual',
    quickStartTour: 'Guía Rápida',
  },
  fr: {
    brand: 'BloomGuard AI',
    tagline: 'Détecter avant la chute.',
    tabScan: 'Scanner Fleur',
    tabFarms: 'Mes Parcelles',
    tabInvestigate: 'Chute & Voix',
    tabWeather: 'Météo & Carte',
    tabFollowups: 'Rappels & Guide',
    tabAgronomist: 'Agronomes',
    heroTitle: 'Vérifiez la Santé de vos Fleurs en Quelques Secondes',
    heroSubtitle:
      'Prenez une photo nette de la fleur ou du bourgeon pour repérer un stress précoce et recevoir des alertes gel et humidité en temps réel.',
    ctaScan: 'Prendre / Importer une Photo',
    ctaInvestigate: 'Analyser la Chute de Fleurs',
    captureGuideTitle: 'Conseils Photo Rapides',
    captureTip1: 'Gardez le soleil derrière vous pour bien éclairer la fleur.',
    captureTip2: 'Tenez le téléphone à 15–25 cm et touchez pour faire la mise au point.',
    captureTip3: 'Ne couvrez pas les pétales avec vos doigts.',
    captureTip4: 'Prenez la grappe entière et un gros plan.',
    lowDataMode: 'Mode Économie de Données',
    listenGuidance: 'Écouter le Guide',
    frostAlertTitle: 'Alerte Risque de Gel',
    humidityAlertTitle: 'Alerte Forte Humidité',
    weatherNormalTitle: 'Conditions Météo Normales',
    useCurrentLocation: 'Utiliser Ma Position Actuelle',
    quickStartTour: 'Guide Rapide',
  },
};

for (const langInfo of SUPPORTED_LANGUAGES) {
  const code = langInfo.code;
  if (!UI_TRANSLATIONS[code]) {
    UI_TRANSLATIONS[code] = {};
  }
  const extra = EXTRA_UI_TRANSLATIONS[code];
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (!(k in UI_TRANSLATIONS[code])) {
        UI_TRANSLATIONS[code][k] = v;
      }
    }
  }
}

export type TranslationVars = Record<string, string | number | null | undefined>;

export function t(lang: Language, key: string, vars?: TranslationVars): string {
  const raw =
    UI_TRANSLATIONS[lang]?.[key] ??
    EXTRA_UI_TRANSLATIONS[lang]?.[key] ??
    TRANSLATIONS[lang]?.[key] ??
    UI_TRANSLATIONS.en?.[key] ??
    EXTRA_UI_TRANSLATIONS.en?.[key] ??
    TRANSLATIONS.en?.[key] ??
    key;

  if (!vars) return raw;
  return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, token) => {
    const replacement = vars[token];
    return replacement !== undefined && replacement !== null ? String(replacement) : match;
  });
}

export function createTranslator(lang: Language) {
  return (key: string, vars?: TranslationVars) => t(lang, key, vars);
}

const OFFLINE_CONDITION_SPEECH: Record<Language, Record<string, string>> = {
  en: {
    healthy: 'The plant looks healthy. Continue routine morning checks.',
    suspected_fungal: 'Possible fungal infection detected. Remove affected lower leaves and water only at the soil base.',
    suspected_bacterial: 'Possible bacterial spot detected. Avoid overhead watering and disinfect pruning tools.',
    suspected_viral: 'Possible viral stress or vector damage detected. Check leaf undersides for insects and isolate affected plants.',
    insect_damage: 'Insect or mite feeding damage detected. Inspect leaf undersides and bud bases early in the morning.',
    nutrient_stress: 'Possible nutrient or root-uptake stress detected. Check soil moisture and balanced feeding.',
    abiotic_stress: 'Possible heat, frost, or moisture stress detected. Maintain steady root-zone moisture and morning airflow.',
    uncertain: 'Photo is unclear or needs closer inspection. Take a sharp close-up in clear daylight.',
  },
  kn: {
    healthy: 'ಗಿಡವು ಆರೋಗ್ಯಕರವಾಗಿ ಕಾಣುತ್ತಿದೆ. ಬೆಳಗಿನ ನಿಯಮಿತ ತಪಾಸಣೆ ಮುಂದುವರಿಸಿ.',
    suspected_fungal: 'ಶಿಲೀಂಧ್ರ ಸೋಂಕಿನ ಲಕ್ಷಣ ಕಂಡುಬಂದಿದೆ. ಬಾಧಿತ ಕೆಳಗಿನ ಎಲೆಗಳನ್ನು ತೆಗೆದು ಬೇರಿನ ಬಳಿ ಮಾತ್ರ ನೀರು ಹಾಕಿ.',
    suspected_bacterial: 'ಬ್ಯಾಕ್ಟೀರಿಯಾ ಮಚ್ಚೆ ಲಕ್ಷಣ ಕಂಡುಬಂದಿದೆ. ಮೇಲಿನಿಂದ ನೀರು ಸಿಂಪಡಿಸಬೇಡಿ ಮತ್ತು ಕತ್ತರಿ ಸ್ವಚ್ಛಗೊಳಿಸಿ.',
    suspected_viral: 'ವೈರಸ್ ಅಥವಾ ಕೀಟ ಹಾನಿಯ ಲಕ್ಷಣ ಕಂಡುಬಂದಿದೆ. ಎಲೆಯ ಕೆಳಭಾಗವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    insect_damage: 'ಕೀಟ ಅಥವಾ ನುಸಿ ಹಾನಿ ಕಂಡುಬಂದಿದೆ. ಬೆಳಗ್ಗೆ ಎಲೆಯ ಕೆಳಭಾಗ ಮತ್ತು ಮೊಗ್ಗುಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
    nutrient_stress: 'ಪೋಷಕಾಂಶ ಅಥವಾ ತೇವಾಂಶದ ಒತ್ತಡ ಕಂಡುಬಂದಿದೆ. ಮಣ್ಣಿನ ತೇವಾಂಶ ಪರಿಶೀಲಿಸಿ.',
    abiotic_stress: 'ಬಿಸಿಲು, ಚಳಿ ಅಥವಾ ನೀರಿನ ಒತ್ತಡ ಕಂಡುಬಂದಿದೆ. ಬೇರಿನ ಬಳಿ ಸಮತೋಲಿತ ತೇವಾಂಶ ಕಾಪಾಡಿ.',
    uncertain: 'ಚಿತ್ರ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ಹಗಲಿನ ಬೆಳಕಿನಲ್ಲಿ ಹತ್ತಿರದ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
  },
  hi: {
    healthy: 'पौधा स्वस्थ दिख रहा है। सुबह की नियमित जांच जारी रखें।',
    suspected_fungal: 'फफूंद संक्रमण के लक्षण दिख रहे हैं। प्रभावित निचली पत्तियां हटाएं और पानी केवल जड़ के पास दें।',
    suspected_bacterial: 'बैक्टीरियल धब्बों के लक्षण हैं। ऊपर से पानी न डालें और छंटाई के औजार साफ रखें।',
    suspected_viral: 'वायरस या रस चूसने वाले कीटों के लक्षण दिख रहे हैं। पत्तियों के नीचे की ओर जांच करें।',
    insect_damage: 'कीट या माइट के नुकसान के लक्षण हैं। सुबह पत्तियों के नीचे और कलियों की जांच करें।',
    nutrient_stress: 'पोषक तत्व या जड़ तनाव के लक्षण दिख रहे हैं। मिट्टी की नमी और संतुलित खाद जांचें।',
    abiotic_stress: 'गर्मी, पाला या नमी का तनाव दिख रहा है। जड़ों के पास संतुलित नमी बनाए रखें।',
    uncertain: 'फोटो स्पष्ट नहीं है। साफ दिन के उजाले में पास से स्पष्ट फोटो लें।',
  },
  mr: {
    healthy: 'रोप निरोगी दिसत आहे. सकाळची नियमित तपासणी सुरू ठेवा.',
    suspected_fungal: 'बुरशीजन्य रोगाची लक्षणे दिसत आहेत. बाधित खालची पाने काढून फक्त मुळांजवळ पाणी द्या.',
    suspected_bacterial: 'जीवाणूजन्य ठिपक्यांची लक्षणे आहेत. वरून पाणी देणे टाळा आणि कात्री स्वच्छ ठेवा.',
    suspected_viral: 'विषाणू किंवा किडींचा ताण दिसत आहे. पानांच्या खालच्या बाजूची तपासणी करा.',
    insect_damage: 'कीड किंवा कोळी यांचा प्रादुर्भाव दिसत आहे. सकाळी पानांच्या खाली आणि कळ्या तपासा.',
    nutrient_stress: 'अन्नद्रव्य किंवा मुळांचा ताण दिसत आहे. मातीतील ओलावा आणि संतुलित खत तपासा.',
    abiotic_stress: 'उष्णता, थंडी किंवा पाण्याचा ताण दिसत आहे. मुळांजवळ योग्य ओलावा राखा.',
    uncertain: 'फोटो स्पष्ट नाही. दिवसाच्या उजेडात जवळून स्पष्ट फोटो काढा.',
  },
  ta: {
    healthy: 'செடி ஆரோக்கியமாக உள்ளது. காலை நேர வழக்கமான சோதனையைத் தொடரவும்.',
    suspected_fungal: 'பூஞ்சை தொற்று அறிகுறி தெரிகிறது. பாதிக்கப்பட்ட கீழ் இலைகளை அகற்றி வேர் பகுதியில் மட்டும் நீர் ஊற்றவும்.',
    suspected_bacterial: 'பாக்டீரியா புள்ளி அறிகுறி தெரிகிறது. மேலிருந்து நீர் தெளிப்பதை தவிர்த்து கத்தரிக்கோலை சுத்தம் செய்யவும்.',
    suspected_viral: 'வைரஸ் அல்லது சாறு உறிஞ்சும் பூச்சி தாக்குதல் தெரிகிறது. இலையின் அடிப்பகுதியைச் சரிபார்க்கவும்.',
    insect_damage: 'பூச்சி அல்லது சிலந்தி சேதம் தெரிகிறது. காலையில் இலை அடிப்பகுதி மற்றும் மொட்டுகளைப் பார்க்கவும்.',
    nutrient_stress: 'ஊட்டச்சத்து அல்லது வேர் அழுத்தம் தெரிகிறது. மண் ஈரப்பதம் மற்றும் உர அளவைச் சரிபார்க்கவும்.',
    abiotic_stress: 'வெயில், குளிர் அல்லது நீர் அழுத்தம் தெரிகிறது. வேர் பகுதியில் சீரான ஈரப்பதத்தை பராமரிக்கவும்.',
    uncertain: 'புகைப்படம் தெளிவாக இல்லை. பகல் வெளிச்சத்தில் அருகில் இருந்து தெளிவான படம் எடுக்கவும்.',
  },
  te: {
    healthy: 'మొక్క ఆరోగ్యంగా ఉంది. ఉదయం పూట సాధారణ పరిశీలన కొనసాగించండి.',
    suspected_fungal: 'ఫంగస్ వ్యాధి లక్షణాలు కనిపిస్తున్నాయి. ప్రభావిత కింది ఆకులను తొలగించి వేర్ల వద్ద మాత్రమే నీరు పోయండి.',
    suspected_bacterial: 'బ్యాక్టీరియా మచ్చల లక్షణాలు ఉన్నాయి. పైనుండి నీరు చల్లకండి మరియు కత్తెరలను శుభ్రం చేయండి.',
    suspected_viral: 'వైరస్ లేదా రసం పీల్చే పురుగుల లక్షణాలు ఉన్నాయి. ఆకుల కింది భాగాన్ని పరిశీలించండి.',
    insect_damage: 'పురుగులు లేదా నల్లి నష్టం కనిపిస్తోంది. ఉదయం ఆకుల కింది భాగం మరియు మొగ్గలను తనిఖీ చేయండి.',
    nutrient_stress: 'పోషకాల లోపం లేదా వేరు ఒత్తిడి కనిపిస్తోంది. నేల తేమ మరియు ఎరువులను సరిచూడండి.',
    abiotic_stress: 'వేడి, చలి లేదా తేమ ఒత్తిడి కనిపిస్తోంది. వేర్ల వద్ద సమతుల్య తేమను ఉంచండి.',
    uncertain: 'ఫోటో స్పష్టంగా లేదు. పగటి వెలుతురులో దగ్గరగా స్పష్టమైన ఫోటో తీయండి.',
  },
  ml: {
    healthy: 'ചെടി ആരോഗ്യത്തോടെ കാണപ്പെടുന്നു. രാവിലെയുള്ള പതിവ് പരിശോധന തുടരുക.',
    suspected_fungal: 'ഫംഗസ് ബാധയുടെ ലക്ഷണങ്ങൾ കാണുന്നു. ബാധിച്ച താഴത്തെ ഇലകൾ മാറ്റി വേരിന്റെ ചുവട്ടിൽ മാത്രം നനയ്ക്കുക.',
    suspected_bacterial: 'ബാക്ടീരിയൽ പുള്ളി ലക്ഷണങ്ങൾ കാണുന്നു. മുകളിൽ നിന്ന് വെള്ളം തളിക്കരുത്, കത്രിക അണുവിമുക്തമാക്കുക.',
    suspected_viral: 'വൈറസ് അല്ലെങ്കിൽ കീടബാധയുടെ ലക്ഷണങ്ങൾ കാണുന്നു. ഇലയുടെ അടിഭാഗം പരിശോധിക്കുക.',
    insect_damage: 'കീടബാധയോ മൈറ്റ് ആക്രമണമോ കാണുന്നു. രാവിലെ ഇലയുടെ അടിഭാഗവും മൊട്ടുകളും പരിശോധിക്കുക.',
    nutrient_stress: 'പോഷകക്കുറവ് അല്ലെങ്കിൽ വേരിന് സമ്മർദ്ദം കാണുന്നു. മണ്ണിലെ ഈർപ്പവും വളവും പരിശോധിക്കുക.',
    abiotic_stress: 'ചൂട്, തണുപ്പ് അല്ലെങ്കിൽ ഈർപ്പ സമ്മർദ്ദം കാണുന്നു. വേരിനു ചുറ്റും മിതമായ ഈർപ്പം നിലനിർത്തുക.',
    uncertain: 'ചിത്രം വ്യക്തമല്ല. പകൽ വെളിച്ചത്തിൽ അടുത്തുനിന്ന് വ്യക്തമായ ഫോട്ടോ എടുക്കുക.',
  },
  es: {
    healthy: 'La planta se ve saludable. Continúa con las revisiones de rutina por la mañana.',
    suspected_fungal: 'Se detectan posibles signos de hongo. Retira las hojas inferiores afectadas y riega solo en la base.',
    suspected_bacterial: 'Se detectan posibles manchas bacterianas. Evita mojar el follaje y desinfecta las herramientas.',
    suspected_viral: 'Posible estrés viral o por insectos vectores. Revisa el envés de las hojas.',
    insect_damage: 'Se detecta daño por insectos o ácaros. Revisa el envés de las hojas y la base de los brotes.',
    nutrient_stress: 'Posible estrés nutricional o de raíces. Verifica la humedad del suelo y el abonado equilibrado.',
    abiotic_stress: 'Posible estrés por calor, helada o humedad. Mantén riego equilibrado en la raíz y buena ventilación.',
    uncertain: 'La foto no es clara. Toma un acercamiento nítido con buena luz natural.',
  },
  fr: {
    healthy: 'La plante semble saine. Poursuivez vos inspections matinales habituelles.',
    suspected_fungal: 'Signes possibles d’infection fongique. Retirez les feuilles basses atteintes et arrosez uniquement au pied.',
    suspected_bacterial: 'Taches bactériennes possibles. Évitez d’arroser le feuillage et désinfectez les outils.',
    suspected_viral: 'Stress viral ou piqûres de vecteurs possibles. Inspectez le revers des feuilles.',
    insect_damage: 'Dégâts d’insectes ou d’acariens détectés. Vérifiez le revers des feuilles et la base des boutons.',
    nutrient_stress: 'Stress nutritionnel ou racinaire possible. Contrôlez l’humidité du sol et la fertilisation.',
    abiotic_stress: 'Stress thermique, gel ou excès d’humidité possible. Maintenez un arrosage régulier au pied.',
    uncertain: 'La photo est floue ou sombre. Reprenez un gros plan net à la lumière du jour.',
  },
};

export function buildOfflineLocalizedSpeechFallback(params: {
  language: Language;
  crop: string;
  problemName: string;
  visualCondition: string;
  confidencePct: number;
  autoDetected?: boolean;
  explanationEn?: string;
  explanationKn?: string;
  actionsEn?: string[];
  actionsKn?: string[];
}): string {
  const { language, crop, problemName, visualCondition, confidencePct, autoDetected, explanationEn, explanationKn, actionsEn, actionsKn } = params;
  const detectedLabel = t(language, 'detectedCropLabel');
  const cropLead = autoDetected && crop ? `${detectedLabel}: ${crop}.` : `${crop}:`;
  if (language === 'en') {
    return [
      `${cropLead} ${problemName}${confidencePct > 0 ? ` (${confidencePct}% match)` : ''}.`,
      explanationEn || OFFLINE_CONDITION_SPEECH.en[visualCondition] || OFFLINE_CONDITION_SPEECH.en.uncertain,
      ...(actionsEn || []).slice(0, 2),
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (language === 'kn' && (explanationKn || (actionsKn && actionsKn.length > 0))) {
    return [
      `${cropLead} ${problemName}.`,
      explanationKn || OFFLINE_CONDITION_SPEECH.kn[visualCondition] || OFFLINE_CONDITION_SPEECH.kn.uncertain,
      ...(actionsKn || []).slice(0, 2),
    ]
      .filter(Boolean)
      .join(' ');
  }
  const map = OFFLINE_CONDITION_SPEECH[language] || OFFLINE_CONDITION_SPEECH.en;
  const conditionText = map[visualCondition] || map.uncertain;
  return `${cropLead} ${conditionText}`;
}

export const SPEECH_LOCALE_MAP: Record<Language, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  ml: 'ml-IN',
  es: 'es-ES',
  fr: 'fr-FR',
};

const FINDINGS_SPEECH_TEMPLATES: Record<
  Language,
  {
    alertsPrefix: (count: number) => string;
    noAlerts: string;
    remindersPrefix: (pending: number) => string;
    searchPrefix: string;
    articlePrefix: string;
    btnSpeak: string;
    btnPause: string;
    btnResume: string;
    btnStop: string;
  }
> = {
  en: {
    alertsPrefix: (n) => `${n} proactive pest or disease trend ${n === 1 ? 'finding' : 'findings'} detected.`,
    noAlerts: 'No active pest or disease trend alerts right now.',
    remindersPrefix: (n) => `${n} pending follow-up ${n === 1 ? 'reminder' : 'reminders'}.`,
    searchPrefix: 'Verified agricultural search finding:',
    articlePrefix: 'Knowledge article:',
    btnSpeak: 'Announce Findings',
    btnPause: 'Pause',
    btnResume: 'Resume',
    btnStop: 'Stop',
  },
  kn: {
    alertsPrefix: (n) => `${n} ಕೀಟ ಅಥವಾ ರೋಗದ ಮುನ್ನೆಚ್ಚರಿಕೆ ಫಲಿತಾಂಶಗಳು ಕಂಡುಬಂದಿವೆ.`,
    noAlerts: 'ಸದ್ಯಕ್ಕೆ ಯಾವುದೇ ಕೀಟ ಅಥವಾ ರೋಗದ ಮುನ್ನೆಚ್ಚರಿಕೆ ಇಲ್ಲ.',
    remindersPrefix: (n) => `${n} ಬಾಕಿ ಇರುವ ಅನುಸರಣಾ ನೆನಪುಗಳಿವೆ.`,
    searchPrefix: 'ಪರಿಶೀಲಿಸಿದ ಕೃಷಿ ಹುಡುಕಾಟ ಮಾಹಿತಿ:',
    articlePrefix: 'ಕೃಷಿ ಮಾರ್ಗದರ್ಶಿ ಲೇಖನ:',
    btnSpeak: 'ಫಲಿತಾಂಶಗಳನ್ನು ಕೇಳಿ',
    btnPause: 'ವಿರಾಮ',
    btnResume: 'ಮುಂದುವರಿಸಿ',
    btnStop: 'ನಿಲ್ಲಿಸಿ',
  },
  hi: {
    alertsPrefix: (n) => `${n} सक्रिय कीट या रोग प्रवृत्ति चेतावनी मिली है।`,
    noAlerts: 'अभी कोई सक्रिय कीट या रोग चेतावनी नहीं है।',
    remindersPrefix: (n) => `${n} लंबित फॉलो-अप रिमाइंडर हैं।`,
    searchPrefix: 'सत्यापित कृषि खोज परिणाम:',
    articlePrefix: 'कृषि ज्ञान लेख:',
    btnSpeak: 'निष्कर्ष सुनें',
    btnPause: 'रोकें',
    btnResume: 'जारी रखें',
    btnStop: 'बंद करें',
  },
  mr: {
    alertsPrefix: (n) => `${n} सक्रिय कीड किंवा रोग प्रवृत्ती निष्कर्ष आढळले आहेत.`,
    noAlerts: 'सध्या कोणतीही सक्रिय कीड किंवा रोग सूचना नाही.',
    remindersPrefix: (n) => `${n} प्रलंबित फॉलो-अप आठवणी आहेत.`,
    searchPrefix: 'पडताळलेला कृषी शोध निष्कर्ष:',
    articlePrefix: 'कृषी माहिती लेख:',
    btnSpeak: 'निष्कर्ष ऐका',
    btnPause: 'थांबवा',
    btnResume: 'पुढे सुरू ठेवा',
    btnStop: 'बंद करा',
  },
  ta: {
    alertsPrefix: (n) => `${n} பூச்சி அல்லது நோய் போக்கு எச்சரிக்கை கண்டறியப்பட்டுள்ளது.`,
    noAlerts: 'தற்போது செயலில் உள்ள பூச்சி அல்லது நோய் எச்சரிக்கை இல்லை.',
    remindersPrefix: (n) => `${n} நிலுவையில் உள்ள பின்தொடர்தல் நினைவூட்டல்கள் உள்ளன.`,
    searchPrefix: 'சரிபார்க்கப்பட்ட வேளாண் தேடல் முடிவு:',
    articlePrefix: 'வேளாண் வழிகாட்டி கட்டுரை:',
    btnSpeak: 'முடிவுகளைக் கேளுங்கள்',
    btnPause: 'இடைநிறுத்து',
    btnResume: 'தொடர்க',
    btnStop: 'நிறுத்து',
  },
  te: {
    alertsPrefix: (n) => `${n} పురుగు లేదా వ్యాధి ధోరణి హెచ్చరికలు గుర్తించబడ్డాయి.`,
    noAlerts: 'ప్రస్తుతం క్రియాశీల పురుగు లేదా వ్యాధి హెచ్చరికలు లేవు.',
    remindersPrefix: (n) => `${n} పెండింగ్‌లో ఉన్న ఫాలో-అప్ రిమైండర్లు ఉన్నాయి.`,
    searchPrefix: 'ధృవీకరించబడిన వ్యవసాయ శోధన ఫలితం:',
    articlePrefix: 'వ్యవసాయ విజ్ఞాన వ్యాసం:',
    btnSpeak: 'ఫలితాలను వినండి',
    btnPause: 'ఆపు',
    btnResume: 'కొనసాగించు',
    btnStop: 'పూర్తిగా ఆపు',
  },
  ml: {
    alertsPrefix: (n) => `${n} കീട അല്ലെങ്കിൽ രോഗ പ്രവണത കണ്ടെത്തലുകൾ ഉണ്ട്.`,
    noAlerts: 'നിലവിൽ സജീവമായ കീട-രോഗ മുന്നറിയിപ്പുകൾ ഒന്നുമില്ല.',
    remindersPrefix: (n) => `${n} തീർപ്പാക്കാത്ത ഫോളോ-അപ്പ് ഓർമ്മപ്പെടുത്തലുകൾ ഉണ്ട്.`,
    searchPrefix: 'സാധൂകരിച്ച കാർഷിക തിരയൽ ഫലം:',
    articlePrefix: 'കാർഷിക അറിവ് ലേഖനം:',
    btnSpeak: 'കണ്ടെത്തലുകൾ കേൾക്കുക',
    btnPause: 'താൽക്കാലികമായി നിർത്തുക',
    btnResume: 'തുടരുക',
    btnStop: 'നിർത്തുക',
  },
  es: {
    alertsPrefix: (n) => `Se detectaron ${n} ${n === 1 ? 'hallazgo' : 'hallazgos'} activos de tendencia de plagas o enfermedades.`,
    noAlerts: 'No hay alertas activas de tendencia de plagas en este momento.',
    remindersPrefix: (n) => `Tienes ${n} ${n === 1 ? 'recordatorio pendiente' : 'recordatorios pendientes'}.`,
    searchPrefix: 'Resultado agrícola verificado:',
    articlePrefix: 'Artículo de conocimiento:',
    btnSpeak: 'Escuchar Hallazgos',
    btnPause: 'Pausar',
    btnResume: 'Reanudar',
    btnStop: 'Detener',
  },
  fr: {
    alertsPrefix: (n) => `${n} ${n === 1 ? 'alerte active détectée' : 'alertes actives détectées'} concernant les ravageurs ou maladies.`,
    noAlerts: 'Aucune alerte de tendance phytosanitaire active pour le moment.',
    remindersPrefix: (n) => `${n} ${n === 1 ? 'rappel en attente' : 'rappels en attente'}.`,
    searchPrefix: 'Résultat agricole vérifié :',
    articlePrefix: 'Article de référence :',
    btnSpeak: 'Écouter les Résultats',
    btnPause: 'Pause',
    btnResume: 'Reprendre',
    btnStop: 'Arrêter',
  },
};

export function getFindingsSpeechLabels(lang: Language) {
  return FINDINGS_SPEECH_TEMPLATES[lang] || FINDINGS_SPEECH_TEMPLATES.en;
}

export function buildLocalizedFindingsAnnouncement(params: {
  lang: Language;
  alerts: Array<{ title?: string; message?: string; recommendedAction?: string }>;
  pendingFollowUpsCount: number;
  searchSummary?: string;
}): string {
  const tpl = FINDINGS_SPEECH_TEMPLATES[params.lang] || FINDINGS_SPEECH_TEMPLATES.en;
  const parts: string[] = [];

  if (params.alerts.length > 0) {
    parts.push(tpl.alertsPrefix(params.alerts.length));
    const top = params.alerts[0];
    if (top?.title) parts.push(`${top.title}.`);
    if (top?.message) parts.push(`${top.message}`);
    if (top?.recommendedAction) parts.push(`${top.recommendedAction}`);
  } else {
    parts.push(tpl.noAlerts);
  }

  if (params.pendingFollowUpsCount > 0) {
    parts.push(tpl.remindersPrefix(params.pendingFollowUpsCount));
  }

  if (params.searchSummary && params.searchSummary.trim()) {
    parts.push(`${tpl.searchPrefix} ${params.searchSummary.trim().slice(0, 450)}`);
  }

  return parts.join(' ');
}
