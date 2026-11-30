import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { byLang } from '../lib/i18n'
import { enterDemo, exitDemo, login, logout, signup, storage, syncState, type AuthError } from '../lib/account'
import { account, mode, overlay, shop } from '../lib/state'
import { Logo, Wordmark } from './Logo'
import { Sheet } from './Sheets'
import { ArrowLeftIcon, LogInIcon, StoreIcon, UserPlusIcon } from './icons'
import './auth.css'

export const authText = byLang({
  en: {
    title: 'Your khata, safe in your account',
    newAccount: 'New account',
    login: 'Log in',
    demo: 'Try the demo',
    demoHint: 'Sharma Store with sample entries, kept for 7 days',
    phone: 'Mobile number',
    pin: '4-digit PIN',
    pinHint: 'Like an ATM PIN. Remember it.',
    shopName: 'Shop name',
    shopPlaceholder: 'e.g. Patel Kirana',
    create: 'Create account',
    enter: 'Log in',
    back: 'Back',
    memoryNote: 'Temporary storage: data resets when the server restarts.',
    profile: 'Profile',
    logout: 'Log out',
    exitDemo: 'Exit demo',
    demoMode: 'Demo mode. This sample shop is deleted after 7 days.',
    saved: 'Saved to your account',
    saving: 'Saving…',
    offline: 'No internet. Changes need internet to save.',
    error: "Couldn't save the last change.",
    errors: {
      bad_phone: 'Enter a 10-digit mobile number',
      bad_pin: 'PIN must be 4 digits',
      exists: 'This number already has an account. Log in instead.',
      wrong_pin: 'Wrong PIN. {n} tries left.',
      locked: 'Too many wrong PINs. Try again after 15 minutes.',
      not_found: 'No account for this number. Create one.',
      not_configured: "Accounts aren't set up on this server yet.",
      busy: 'Too many tries. Wait a minute.',
      network: 'No internet. Try again.',
      generic: 'Something went wrong. Try again.',
    },
  },
  hi: {
    title: 'आपका खाता, आपके नाम से सुरक्षित',
    newAccount: 'नया खाता बनाएँ',
    login: 'लॉग इन करें',
    demo: 'डेमो देखें',
    demoHint: 'शर्मा स्टोर, नमूने के हिसाब के साथ। 7 दिन तक रहेगा',
    phone: 'मोबाइल नंबर',
    pin: '4 अंकों का PIN',
    pinHint: 'ATM PIN जैसा। याद रखिए।',
    shopName: 'दुकान का नाम',
    shopPlaceholder: 'जैसे: पटेल किराना',
    create: 'खाता बनाएँ',
    enter: 'लॉग इन',
    back: 'वापस',
    memoryNote: 'अस्थायी स्टोरेज: सर्वर दोबारा चालू होने पर डेटा मिट जाएगा।',
    profile: 'प्रोफ़ाइल',
    logout: 'लॉग आउट',
    exitDemo: 'डेमो बंद करें',
    demoMode: 'डेमो चल रहा है। यह नमूना दुकान 7 दिन बाद हट जाएगी।',
    saved: 'खाते में सेव है',
    saving: 'सेव हो रहा है…',
    offline: 'इंटरनेट नहीं है। सेव के लिए इंटरनेट चाहिए।',
    error: 'पिछला बदलाव सेव नहीं हुआ।',
    errors: {
      bad_phone: '10 अंकों का मोबाइल नंबर लिखिए',
      bad_pin: 'PIN 4 अंकों का होना चाहिए',
      exists: 'इस नंबर का खाता पहले से है। लॉग इन कीजिए।',
      wrong_pin: 'PIN गलत है। {n} बार और कोशिश कर सकते हैं।',
      locked: 'बहुत बार गलत PIN। 15 मिनट बाद कोशिश कीजिए।',
      not_found: 'इस नंबर का कोई खाता नहीं। नया खाता बनाइए।',
      not_configured: 'इस सर्वर पर अभी खाते चालू नहीं हैं।',
      busy: 'बहुत कोशिशें हो गईं। एक मिनट रुकिए।',
      network: 'इंटरनेट नहीं है। फिर कोशिश कीजिए।',
      generic: 'कुछ गड़बड़ हुई। फिर कोशिश कीजिए।',
    },
  },
  gu: {
    title: 'તમારું ખાતું, તમારા નામે સુરક્ષિત',
    newAccount: 'નવું ખાતું બનાવો',
    login: 'લોગ ઇન કરો',
    demo: 'ડેમો જુઓ',
    demoHint: 'શર્મા સ્ટોર, નમૂનાના હિસાબ સાથે. 7 દિવસ રહેશે',
    phone: 'મોબાઇલ નંબર',
    pin: '4 આંકડાનો PIN',
    pinHint: 'ATM PIN જેવો. યાદ રાખો.',
    shopName: 'દુકાનનું નામ',
    shopPlaceholder: 'જેમ કે: પટેલ કિરાણા',
    create: 'ખાતું બનાવો',
    enter: 'લોગ ઇન',
    back: 'પાછા',
    memoryNote: 'કામચલાઉ સ્ટોરેજ: સર્વર ફરી ચાલુ થાય ત્યારે ડેટા ભૂંસાઈ જશે.',
    profile: 'પ્રોફાઇલ',
    logout: 'લોગ આઉટ',
    exitDemo: 'ડેમો બંધ કરો',
    demoMode: 'ડેમો ચાલુ છે. આ નમૂના દુકાન 7 દિવસ પછી નીકળી જશે.',
    saved: 'ખાતામાં સેવ છે',
    saving: 'સેવ થાય છે…',
    offline: 'ઇન્ટરનેટ નથી. સેવ માટે ઇન્ટરનેટ જોઈએ.',
    error: 'છેલ્લો ફેરફાર સેવ ન થયો.',
    errors: {
      bad_phone: '10 આંકડાનો મોબાઇલ નંબર લખો',
      bad_pin: 'PIN 4 આંકડાનો હોવો જોઈએ',
      exists: 'આ નંબરનું ખાતું પહેલેથી છે. લોગ ઇન કરો.',
      wrong_pin: 'PIN ખોટો છે. હજી {n} વાર પ્રયત્ન કરી શકો.',
      locked: 'ઘણી વાર ખોટો PIN. 15 મિનિટ પછી પ્રયત્ન કરો.',
      not_found: 'આ નંબરનું કોઈ ખાતું નથી. નવું ખાતું બનાવો.',
      not_configured: 'આ સર્વર પર હજી ખાતાં ચાલુ નથી.',
      busy: 'ઘણા પ્રયત્નો થયા. એક મિનિટ રાહ જુઓ.',
      network: 'ઇન્ટરનેટ નથી. ફરી પ્રયત્ન કરો.',
      generic: 'કંઈક ગડબડ થઈ. ફરી પ્રયત્ન કરો.',
    },
  },
  mr: {
    title: 'तुमचं खातं, तुमच्या नावाने सुरक्षित',
    newAccount: 'नवीन खातं उघडा',
    login: 'लॉग इन करा',
    demo: 'डेमो बघा',
    demoHint: 'शर्मा स्टोअर, नमुना हिशोबासह. 7 दिवस राहील',
    phone: 'मोबाइल नंबर',
    pin: '4 अंकी PIN',
    pinHint: 'ATM PIN सारखा. लक्षात ठेवा.',
    shopName: 'दुकानाचं नाव',
    shopPlaceholder: 'उदा: पाटील किराणा',
    create: 'खातं उघडा',
    enter: 'लॉग इन',
    back: 'मागे',
    memoryNote: 'तात्पुरतं स्टोरेज: सर्व्हर पुन्हा सुरू झाल्यावर डेटा जाईल.',
    profile: 'प्रोफाइल',
    logout: 'लॉग आउट',
    exitDemo: 'डेमो बंद करा',
    demoMode: 'डेमो चालू आहे. हे नमुना दुकान 7 दिवसांनी काढलं जाईल.',
    saved: 'खात्यात सेव्ह आहे',
    saving: 'सेव्ह होतंय…',
    offline: 'इंटरनेट नाही. सेव्हसाठी इंटरनेट लागेल.',
    error: 'शेवटचा बदल सेव्ह झाला नाही.',
    errors: {
      bad_phone: '10 अंकी मोबाइल नंबर लिहा',
      bad_pin: 'PIN 4 अंकी असायला हवा',
      exists: 'या नंबरचं खातं आधीच आहे. लॉग इन करा.',
      wrong_pin: 'PIN चुकीचा आहे. अजून {n} वेळा प्रयत्न करू शकता.',
      locked: 'खूप वेळा चुकीचा PIN. 15 मिनिटांनी प्रयत्न करा.',
      not_found: 'या नंबरचं खातं नाही. नवीन खातं उघडा.',
      not_configured: 'या सर्व्हरवर अजून खाती सुरू नाहीत.',
      busy: 'खूप प्रयत्न झाले. एक मिनिट थांबा.',
      network: 'इंटरनेट नाही. पुन्हा प्रयत्न करा.',
      generic: 'काहीतरी चुकलं. पुन्हा प्रयत्न करा.',
    },
  },
  bn: {
    title: 'আপনার খাতা, আপনার নামে সুরক্ষিত',
    newAccount: 'নতুন অ্যাকাউন্ট খুলুন',
    login: 'লগ ইন করুন',
    demo: 'ডেমো দেখুন',
    demoHint: 'শর্মা স্টোর, নমুনা হিসাব সহ। 7 দিন থাকবে',
    phone: 'মোবাইল নম্বর',
    pin: '4 অঙ্কের PIN',
    pinHint: 'ATM PIN-এর মতো। মনে রাখবেন।',
    shopName: 'দোকানের নাম',
    shopPlaceholder: 'যেমন: দত্ত স্টোর',
    create: 'অ্যাকাউন্ট খুলুন',
    enter: 'লগ ইন',
    back: 'ফিরে যান',
    memoryNote: 'অস্থায়ী স্টোরেজ: সার্ভার আবার চালু হলে ডেটা মুছে যাবে।',
    profile: 'প্রোফাইল',
    logout: 'লগ আউট',
    exitDemo: 'ডেমো বন্ধ করুন',
    demoMode: 'ডেমো চলছে। এই নমুনা দোকান 7 দিন পরে মুছে যাবে।',
    saved: 'অ্যাকাউন্টে সেভ আছে',
    saving: 'সেভ হচ্ছে…',
    offline: 'ইন্টারনেট নেই। সেভ করতে ইন্টারনেট লাগবে।',
    error: 'শেষ বদলটা সেভ হয়নি।',
    errors: {
      bad_phone: '10 অঙ্কের মোবাইল নম্বর লিখুন',
      bad_pin: 'PIN 4 অঙ্কের হতে হবে',
      exists: 'এই নম্বরে আগেই অ্যাকাউন্ট আছে। লগ ইন করুন।',
      wrong_pin: 'PIN ভুল। আরও {n} বার চেষ্টা করতে পারেন।',
      locked: 'অনেকবার ভুল PIN। 15 মিনিট পরে চেষ্টা করুন।',
      not_found: 'এই নম্বরে কোনো অ্যাকাউন্ট নেই। নতুন খুলুন।',
      not_configured: 'এই সার্ভারে এখনও অ্যাকাউন্ট চালু হয়নি।',
      busy: 'অনেকবার চেষ্টা হয়েছে। এক মিনিট অপেক্ষা করুন।',
      network: 'ইন্টারনেট নেই। আবার চেষ্টা করুন।',
      generic: 'কিছু গোলমাল হয়েছে। আবার চেষ্টা করুন।',
    },
  },
  ta: {
    title: 'உங்கள் கணக்கு, உங்கள் பெயரில் பாதுகாப்பாக',
    newAccount: 'புதிய கணக்கு',
    login: 'உள்நுழை',
    demo: 'டெமோ பார்',
    demoHint: 'ஷர்மா ஸ்டோர், மாதிரி கணக்குகளுடன். 7 நாள் இருக்கும்',
    phone: 'மொபைல் எண்',
    pin: '4 இலக்க PIN',
    pinHint: 'ATM PIN போல. நினைவில் வையுங்கள்.',
    shopName: 'கடையின் பெயர்',
    shopPlaceholder: 'எ.கா: முருகன் ஸ்டோர்',
    create: 'கணக்கு உருவாக்கு',
    enter: 'உள்நுழை',
    back: 'பின்செல்',
    memoryNote: 'தற்காலிக சேமிப்பு: சர்வர் மீண்டும் தொடங்கும்போது தரவு அழியும்.',
    profile: 'சுயவிவரம்',
    logout: 'வெளியேறு',
    exitDemo: 'டெமோவை மூடு',
    demoMode: 'டெமோ நடக்கிறது. இந்த மாதிரி கடை 7 நாளில் நீக்கப்படும்.',
    saved: 'கணக்கில் சேமிக்கப்பட்டது',
    saving: 'சேமிக்கிறது…',
    offline: 'இணையம் இல்லை. சேமிக்க இணையம் தேவை.',
    error: 'கடைசி மாற்றம் சேமிக்கப்படவில்லை.',
    errors: {
      bad_phone: '10 இலக்க மொபைல் எண்ணை எழுதுங்கள்',
      bad_pin: 'PIN 4 இலக்கமாக இருக்க வேண்டும்',
      exists: 'இந்த எண்ணுக்கு ஏற்கனவே கணக்கு உள்ளது. உள்நுழையுங்கள்.',
      wrong_pin: 'PIN தவறு. இன்னும் {n} முறை முயற்சிக்கலாம்.',
      locked: 'பலமுறை தவறான PIN. 15 நிமிடம் கழித்து முயற்சிக்கவும்.',
      not_found: 'இந்த எண்ணுக்கு கணக்கு இல்லை. புதிதாக உருவாக்குங்கள்.',
      not_configured: 'இந்த சர்வரில் இன்னும் கணக்குகள் இயக்கப்படவில்லை.',
      busy: 'பலமுறை முயற்சித்துவிட்டீர்கள். ஒரு நிமிடம் காத்திருங்கள்.',
      network: 'இணையம் இல்லை. மீண்டும் முயற்சிக்கவும்.',
      generic: 'ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும்.',
    },
  },
  te: {
    title: 'మీ ఖాతా, మీ పేరుతో సురక్షితం',
    newAccount: 'కొత్త ఖాతా',
    login: 'లాగిన్ అవ్వండి',
    demo: 'డెమో చూడండి',
    demoHint: 'శర్మ స్టోర్, నమూనా లెక్కలతో. 7 రోజులు ఉంటుంది',
    phone: 'మొబైల్ నంబర్',
    pin: '4 అంకెల PIN',
    pinHint: 'ATM PIN లాగా. గుర్తుంచుకోండి.',
    shopName: 'షాప్ పేరు',
    shopPlaceholder: 'ఉదా: లక్ష్మి స్టోర్',
    create: 'ఖాతా తెరవండి',
    enter: 'లాగిన్',
    back: 'వెనక్కి',
    memoryNote: 'తాత్కాలిక నిల్వ: సర్వర్ మళ్ళీ మొదలైతే డేటా పోతుంది.',
    profile: 'ప్రొఫైల్',
    logout: 'లాగ్ అవుట్',
    exitDemo: 'డెమో మూసివేయి',
    demoMode: 'డెమో నడుస్తోంది. ఈ నమూనా షాప్ 7 రోజుల తర్వాత తీసేయబడుతుంది.',
    saved: 'ఖాతాలో సేవ్ అయింది',
    saving: 'సేవ్ అవుతోంది…',
    offline: 'ఇంటర్నెట్ లేదు. సేవ్ చేయడానికి ఇంటర్నెట్ కావాలి.',
    error: 'చివరి మార్పు సేవ్ కాలేదు.',
    errors: {
      bad_phone: '10 అంకెల మొబైల్ నంబర్ రాయండి',
      bad_pin: 'PIN 4 అంకెలు ఉండాలి',
      exists: 'ఈ నంబర్‌కు ఇప్పటికే ఖాతా ఉంది. లాగిన్ అవ్వండి.',
      wrong_pin: 'PIN తప్పు. ఇంకా {n} సార్లు ప్రయత్నించవచ్చు.',
      locked: 'చాలాసార్లు తప్పు PIN. 15 నిమిషాల తర్వాత ప్రయత్నించండి.',
      not_found: 'ఈ నంబర్‌కు ఖాతా లేదు. కొత్తది తెరవండి.',
      not_configured: 'ఈ సర్వర్‌లో ఇంకా ఖాతాలు మొదలుకాలేదు.',
      busy: 'చాలా ప్రయత్నాలు అయ్యాయి. ఒక్క నిమిషం ఆగండి.',
      network: 'ఇంటర్నెట్ లేదు. మళ్ళీ ప్రయత్నించండి.',
      generic: 'ఏదో పొరపాటు జరిగింది. మళ్ళీ ప్రయత్నించండి.',
    },
  },
  kn: {
    title: 'ನಿಮ್ಮ ಖಾತೆ, ನಿಮ್ಮ ಹೆಸರಿನಲ್ಲಿ ಸುರಕ್ಷಿತ',
    newAccount: 'ಹೊಸ ಖಾತೆ',
    login: 'ಲಾಗಿನ್ ಮಾಡಿ',
    demo: 'ಡೆಮೊ ನೋಡಿ',
    demoHint: 'ಶರ್ಮಾ ಸ್ಟೋರ್, ಮಾದರಿ ಲೆಕ್ಕಗಳೊಂದಿಗೆ. 7 ದಿನ ಇರುತ್ತದೆ',
    phone: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    pin: '4 ಅಂಕಿಯ PIN',
    pinHint: 'ATM PIN ತರಹ. ನೆನಪಿಟ್ಟುಕೊಳ್ಳಿ.',
    shopName: 'ಅಂಗಡಿಯ ಹೆಸರು',
    shopPlaceholder: 'ಉದಾ: ಮಂಜುನಾಥ ಸ್ಟೋರ್',
    create: 'ಖಾತೆ ತೆರೆಯಿರಿ',
    enter: 'ಲಾಗಿನ್',
    back: 'ಹಿಂದೆ',
    memoryNote: 'ತಾತ್ಕಾಲಿಕ ಸಂಗ್ರಹ: ಸರ್ವರ್ ಮತ್ತೆ ಶುರುವಾದಾಗ ಡೇಟಾ ಅಳಿಸಿಹೋಗುತ್ತದೆ.',
    profile: 'ಪ್ರೊಫೈಲ್',
    logout: 'ಲಾಗ್ ಔಟ್',
    exitDemo: 'ಡೆಮೊ ಮುಚ್ಚಿ',
    demoMode: 'ಡೆಮೊ ನಡೆಯುತ್ತಿದೆ. ಈ ಮಾದರಿ ಅಂಗಡಿ 7 ದಿನಗಳ ನಂತರ ಅಳಿಸಲಾಗುತ್ತದೆ.',
    saved: 'ಖಾತೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ',
    saving: 'ಉಳಿಸಲಾಗುತ್ತಿದೆ…',
    offline: 'ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ. ಉಳಿಸಲು ಇಂಟರ್ನೆಟ್ ಬೇಕು.',
    error: 'ಕೊನೆಯ ಬದಲಾವಣೆ ಉಳಿಯಲಿಲ್ಲ.',
    errors: {
      bad_phone: '10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಬರೆಯಿರಿ',
      bad_pin: 'PIN 4 ಅಂಕಿಯದ್ದಾಗಿರಬೇಕು',
      exists: 'ಈ ಸಂಖ್ಯೆಗೆ ಈಗಾಗಲೇ ಖಾತೆ ಇದೆ. ಲಾಗಿನ್ ಮಾಡಿ.',
      wrong_pin: 'PIN ತಪ್ಪು. ಇನ್ನೂ {n} ಬಾರಿ ಪ್ರಯತ್ನಿಸಬಹುದು.',
      locked: 'ತುಂಬಾ ಬಾರಿ ತಪ್ಪು PIN. 15 ನಿಮಿಷದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.',
      not_found: 'ಈ ಸಂಖ್ಯೆಗೆ ಖಾತೆ ಇಲ್ಲ. ಹೊಸದು ತೆರೆಯಿರಿ.',
      not_configured: 'ಈ ಸರ್ವರ್‌ನಲ್ಲಿ ಇನ್ನೂ ಖಾತೆಗಳು ಶುರುವಾಗಿಲ್ಲ.',
      busy: 'ತುಂಬಾ ಪ್ರಯತ್ನಗಳಾಗಿವೆ. ಒಂದು ನಿಮಿಷ ಕಾಯಿರಿ.',
      network: 'ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
      generic: 'ಏನೋ ತಪ್ಪಾಯಿತು. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    },
  },
  ml: {
    title: 'നിങ്ങളുടെ കണക്ക്, നിങ്ങളുടെ പേരിൽ സുരക്ഷിതം',
    newAccount: 'പുതിയ അക്കൗണ്ട്',
    login: 'ലോഗിൻ ചെയ്യൂ',
    demo: 'ഡെമോ കാണൂ',
    demoHint: 'ശർമ സ്റ്റോർ, മാതൃകാ കണക്കുകളോടെ. 7 ദിവസം ഉണ്ടാകും',
    phone: 'മൊബൈൽ നമ്പർ',
    pin: '4 അക്ക PIN',
    pinHint: 'ATM PIN പോലെ. ഓർത്തുവെക്കൂ.',
    shopName: 'കടയുടെ പേര്',
    shopPlaceholder: 'ഉദാ: ജോസ് സ്റ്റോഴ്സ്',
    create: 'അക്കൗണ്ട് തുറക്കൂ',
    enter: 'ലോഗിൻ',
    back: 'തിരികെ',
    memoryNote: 'താൽക്കാലിക സംഭരണം: സെർവർ വീണ്ടും തുടങ്ങുമ്പോൾ ഡാറ്റ മാഞ്ഞുപോകും.',
    profile: 'പ്രൊഫൈൽ',
    logout: 'ലോഗ് ഔട്ട്',
    exitDemo: 'ഡെമോ അടയ്ക്കൂ',
    demoMode: 'ഡെമോ നടക്കുന്നു. ഈ മാതൃകാ കട 7 ദിവസത്തിന് ശേഷം നീക്കും.',
    saved: 'അക്കൗണ്ടിൽ സേവ് ചെയ്തു',
    saving: 'സേവ് ചെയ്യുന്നു…',
    offline: 'ഇന്റർനെറ്റ് ഇല്ല. സേവ് ചെയ്യാൻ ഇന്റർനെറ്റ് വേണം.',
    error: 'അവസാന മാറ്റം സേവ് ആയില്ല.',
    errors: {
      bad_phone: '10 അക്ക മൊബൈൽ നമ്പർ എഴുതൂ',
      bad_pin: 'PIN 4 അക്കം ആയിരിക്കണം',
      exists: 'ഈ നമ്പറിന് ഇതിനകം അക്കൗണ്ട് ഉണ്ട്. ലോഗിൻ ചെയ്യൂ.',
      wrong_pin: 'PIN തെറ്റാണ്. ഇനി {n} തവണ ശ്രമിക്കാം.',
      locked: 'പലതവണ തെറ്റായ PIN. 15 മിനിറ്റ് കഴിഞ്ഞ് ശ്രമിക്കൂ.',
      not_found: 'ഈ നമ്പറിന് അക്കൗണ്ട് ഇല്ല. പുതിയത് തുറക്കൂ.',
      not_configured: 'ഈ സെർവറിൽ ഇതുവരെ അക്കൗണ്ടുകൾ തുടങ്ങിയിട്ടില്ല.',
      busy: 'പലതവണ ശ്രമിച്ചു. ഒരു മിനിറ്റ് കാത്തിരിക്കൂ.',
      network: 'ഇന്റർനെറ്റ് ഇല്ല. വീണ്ടും ശ്രമിക്കൂ.',
      generic: 'എന്തോ പിശക് പറ്റി. വീണ്ടും ശ്രമിക്കൂ.',
    },
  },
  pa: {
    title: 'ਤੁਹਾਡਾ ਖਾਤਾ, ਤੁਹਾਡੇ ਨਾਂ ਤੇ ਸੁਰੱਖਿਅਤ',
    newAccount: 'ਨਵਾਂ ਖਾਤਾ ਬਣਾਓ',
    login: 'ਲੌਗ ਇਨ ਕਰੋ',
    demo: 'ਡੈਮੋ ਵੇਖੋ',
    demoHint: 'ਸ਼ਰਮਾ ਸਟੋਰ, ਨਮੂਨਾ ਹਿਸਾਬ ਨਾਲ। 7 ਦਿਨ ਰਹੇਗਾ',
    phone: 'ਮੋਬਾਈਲ ਨੰਬਰ',
    pin: '4 ਅੰਕਾਂ ਦਾ PIN',
    pinHint: 'ATM PIN ਵਰਗਾ। ਯਾਦ ਰੱਖੋ।',
    shopName: 'ਦੁਕਾਨ ਦਾ ਨਾਂ',
    shopPlaceholder: 'ਜਿਵੇਂ: ਗਿੱਲ ਕਰਿਆਨਾ',
    create: 'ਖਾਤਾ ਬਣਾਓ',
    enter: 'ਲੌਗ ਇਨ',
    back: 'ਵਾਪਸ',
    memoryNote: 'ਆਰਜ਼ੀ ਸਟੋਰੇਜ: ਸਰਵਰ ਦੁਬਾਰਾ ਚਾਲੂ ਹੋਣ ਤੇ ਡਾਟਾ ਮਿਟ ਜਾਵੇਗਾ।',
    profile: 'ਪ੍ਰੋਫਾਈਲ',
    logout: 'ਲੌਗ ਆਊਟ',
    exitDemo: 'ਡੈਮੋ ਬੰਦ ਕਰੋ',
    demoMode: 'ਡੈਮੋ ਚੱਲ ਰਿਹਾ ਹੈ। ਇਹ ਨਮੂਨਾ ਦੁਕਾਨ 7 ਦਿਨਾਂ ਬਾਅਦ ਹਟ ਜਾਵੇਗੀ।',
    saved: 'ਖਾਤੇ ਵਿੱਚ ਸੇਵ ਹੈ',
    saving: 'ਸੇਵ ਹੋ ਰਿਹਾ ਹੈ…',
    offline: 'ਇੰਟਰਨੈੱਟ ਨਹੀਂ ਹੈ। ਸੇਵ ਲਈ ਇੰਟਰਨੈੱਟ ਚਾਹੀਦਾ ਹੈ।',
    error: 'ਪਿਛਲੀ ਤਬਦੀਲੀ ਸੇਵ ਨਹੀਂ ਹੋਈ।',
    errors: {
      bad_phone: '10 ਅੰਕਾਂ ਦਾ ਮੋਬਾਈਲ ਨੰਬਰ ਲਿਖੋ',
      bad_pin: 'PIN 4 ਅੰਕਾਂ ਦਾ ਹੋਣਾ ਚਾਹੀਦਾ ਹੈ',
      exists: 'ਇਸ ਨੰਬਰ ਦਾ ਖਾਤਾ ਪਹਿਲਾਂ ਹੀ ਹੈ। ਲੌਗ ਇਨ ਕਰੋ।',
      wrong_pin: 'PIN ਗਲਤ ਹੈ। ਹੋਰ {n} ਵਾਰ ਕੋਸ਼ਿਸ਼ ਕਰ ਸਕਦੇ ਹੋ।',
      locked: 'ਬਹੁਤ ਵਾਰ ਗਲਤ PIN। 15 ਮਿੰਟ ਬਾਅਦ ਕੋਸ਼ਿਸ਼ ਕਰੋ।',
      not_found: 'ਇਸ ਨੰਬਰ ਦਾ ਕੋਈ ਖਾਤਾ ਨਹੀਂ। ਨਵਾਂ ਬਣਾਓ।',
      not_configured: 'ਇਸ ਸਰਵਰ ਤੇ ਹਾਲੇ ਖਾਤੇ ਚਾਲੂ ਨਹੀਂ ਹਨ।',
      busy: 'ਬਹੁਤ ਕੋਸ਼ਿਸ਼ਾਂ ਹੋ ਗਈਆਂ। ਇੱਕ ਮਿੰਟ ਰੁਕੋ।',
      network: 'ਇੰਟਰਨੈੱਟ ਨਹੀਂ ਹੈ। ਫਿਰ ਕੋਸ਼ਿਸ਼ ਕਰੋ।',
      generic: 'ਕੁਝ ਗੜਬੜ ਹੋ ਗਈ। ਫਿਰ ਕੋਸ਼ਿਸ਼ ਕਰੋ।',
    },
  },
  or: {
    title: 'ଆପଣଙ୍କ ଖାତା, ଆପଣଙ୍କ ନାମରେ ସୁରକ୍ଷିତ',
    newAccount: 'ନୂଆ ଖାତା ଖୋଲନ୍ତୁ',
    login: 'ଲଗ ଇନ କରନ୍ତୁ',
    demo: 'ଡେମୋ ଦେଖନ୍ତୁ',
    demoHint: 'ଶର୍ମା ଷ୍ଟୋର, ନମୁନା ହିସାବ ସହିତ। 7 ଦିନ ରହିବ',
    phone: 'ମୋବାଇଲ ନମ୍ବର',
    pin: '4 ଅଙ୍କର PIN',
    pinHint: 'ATM PIN ପରି। ମନେ ରଖନ୍ତୁ।',
    shopName: 'ଦୋକାନର ନାମ',
    shopPlaceholder: 'ଯେପରି: ସାହୁ ଷ୍ଟୋର',
    create: 'ଖାତା ଖୋଲନ୍ତୁ',
    enter: 'ଲଗ ଇନ',
    back: 'ପଛକୁ',
    memoryNote: 'ଅସ୍ଥାୟୀ ଷ୍ଟୋରେଜ: ସର୍ଭର ପୁଣି ଚାଲୁ ହେଲେ ଡାଟା ଲିଭିଯିବ।',
    profile: 'ପ୍ରୋଫାଇଲ',
    logout: 'ଲଗ ଆଉଟ',
    exitDemo: 'ଡେମୋ ବନ୍ଦ କରନ୍ତୁ',
    demoMode: 'ଡେମୋ ଚାଲିଛି। ଏହି ନମୁନା ଦୋକାନ 7 ଦିନ ପରେ ହଟିଯିବ।',
    saved: 'ଖାତାରେ ସେଭ ଅଛି',
    saving: 'ସେଭ ହେଉଛି…',
    offline: 'ଇଣ୍ଟରନେଟ ନାହିଁ। ସେଭ ପାଇଁ ଇଣ୍ଟରନେଟ ଦରକାର।',
    error: 'ଶେଷ ବଦଳ ସେଭ ହେଲା ନାହିଁ।',
    errors: {
      bad_phone: '10 ଅଙ୍କର ମୋବାଇଲ ନମ୍ବର ଲେଖନ୍ତୁ',
      bad_pin: 'PIN 4 ଅଙ୍କର ହେବା ଦରକାର',
      exists: 'ଏହି ନମ୍ବରରେ ଆଗରୁ ଖାତା ଅଛି। ଲଗ ଇନ କରନ୍ତୁ।',
      wrong_pin: 'PIN ଭୁଲ। ଆଉ {n} ଥର ଚେଷ୍ଟା କରିପାରିବେ।',
      locked: 'ବହୁତ ଥର ଭୁଲ PIN। 15 ମିନିଟ ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।',
      not_found: 'ଏହି ନମ୍ବରରେ କୌଣସି ଖାତା ନାହିଁ। ନୂଆ ଖୋଲନ୍ତୁ।',
      not_configured: 'ଏହି ସର୍ଭରରେ ଏପର୍ଯ୍ୟନ୍ତ ଖାତା ଚାଲୁ ହୋଇନାହିଁ।',
      busy: 'ବହୁତ ଚେଷ୍ଟା ହେଲାଣି। ଗୋଟିଏ ମିନିଟ ଅପେକ୍ଷା କରନ୍ତୁ।',
      network: 'ଇଣ୍ଟରନେଟ ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
      generic: 'କିଛି ଗଣ୍ଡଗୋଳ ହେଲା। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
    },
  },
})

type Step = 'choose' | 'signup' | 'login'

/** Shown after the language is picked and before the app: account or demo. */
export function Auth({ lang }: { lang: Lang }) {
  const t = authText[lang]
  const [step, setStep] = useState<Step>('choose')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [shopName, setShopName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const temporary = storage.value === 'memory'

  const show = (code: AuthError, attemptsLeft?: number) =>
    setError(t.errors[code].replace('{n}', String(attemptsLeft ?? '')))

  const submit = async (e: Event) => {
    e.preventDefault()
    const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
    if (!/^[6-9]\d{9}$/.test(digits)) return show('bad_phone')
    if (!/^\d{4}$/.test(pin)) return show('bad_pin')
    setBusy(true)
    setError('')
    const r = step === 'signup' ? await signup(digits, pin, shopName) : await login(digits, pin)
    setBusy(false)
    if (r.error) {
      show(r.error, r.attemptsLeft)
      if (r.error === 'wrong_pin') setPin('')
    }
  }

  if (step === 'choose') {
    return (
      <main class="auth">
        <Logo size={96} />
        <h1>
          <Wordmark size={32} />
        </h1>
        <p class="auth-title">{t.title}</p>
        <div class="auth-choices">
          <button class="btn auth-primary" onClick={() => setStep('signup')}>
            <UserPlusIcon size={24} /> {t.newAccount}
          </button>
          <button class="btn auth-secondary" onClick={() => setStep('login')}>
            <LogInIcon size={24} /> {t.login}
          </button>
          <button
            class="btn auth-demo"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setError('')
              const r = await enterDemo()
              setBusy(false)
              if (r.error) show(r.error)
            }}
          >
            <span><StoreIcon size={22} /> {busy ? '…' : t.demo}</span>
            <small>{t.demoHint}</small>
          </button>
        </div>
        {error && (
          <p class="auth-error" role="alert">
            {error}
          </p>
        )}
        {temporary && <p class="auth-note">{t.memoryNote}</p>}
      </main>
    )
  }

  return (
    <main class="auth">
      <Logo size={64} />
      <h1 class="auth-heading">{step === 'signup' ? t.newAccount : t.login}</h1>
      <form class="auth-form" onSubmit={submit} noValidate>
        <label class="auth-field">
          <span>{t.phone}</span>
          <div class="phone-input">
            <span class="cc">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={14}
              value={phone}
              placeholder="98765 43210"
              onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            />
          </div>
        </label>
        <label class="auth-field">
          <span>{t.pin}</span>
          <input
            class="pin-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={step === 'signup' ? 'new-password' : 'current-password'}
            maxLength={4}
            value={pin}
            placeholder="••••"
            onInput={(e) => setPin((e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 4))}
          />
          {step === 'signup' && <small class="auth-hint">{t.pinHint}</small>}
        </label>
        {step === 'signup' && (
          <label class="auth-field">
            <span>{t.shopName}</span>
            <input
              value={shopName}
              maxLength={40}
              placeholder={t.shopPlaceholder}
              onInput={(e) => setShopName((e.target as HTMLInputElement).value)}
            />
          </label>
        )}
        {error && (
          <p class="auth-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn auth-primary" disabled={busy}>
          {busy ? '…' : step === 'signup' ? t.create : t.enter}
        </button>
        <button
          type="button"
          class="btn auth-back"
          onClick={() => {
            setStep('choose')
            setError('')
          }}
        >
          <ArrowLeftIcon size={20} /> {t.back}
        </button>
      </form>
    </main>
  )
}

/** Phone number, shop, sync status and logout. */
export function AccountSheet({ lang }: { lang: Lang }) {
  const t = authText[lang]
  const a = account.value
  const s = syncState.value
  const status = s === 'saving' ? t.saving : s === 'offline' ? t.offline : s === 'error' ? t.error : t.saved
  const close = () => (overlay.value = null)

  if (mode.value !== 'account' || !a) {
    return (
      <Sheet title={t.profile} lang={lang}>
        <p class="profile-note">{t.demoMode}</p>
        <button
          class="btn auth-secondary wide"
          onClick={() => {
            close()
            void exitDemo()
          }}
        >
          {t.exitDemo}
        </button>
      </Sheet>
    )
  }

  return (
    <Sheet title={t.profile} lang={lang}>
      <div class="profile">
        <div class="profile-shop">{shop.value.name}</div>
        <div class="profile-phone">+91 {a.phone.replace(/(\d{5})(\d{5})/, '$1 $2')}</div>
        <p class={`profile-sync s-${s}`}>
          <CloudIcon state={s} /> {status}
        </p>
      </div>
      <button
        class="btn auth-logout wide"
        onClick={async () => {
          close()
          await logout()
        }}
      >
        {t.logout}
      </button>
    </Sheet>
  )
}

export function CloudIcon({ state, size = 20 }: { state: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z" />
      {state === 'saved' && <path d="M9.5 13.5l2 2 3.5-3.5" />}
      {state === 'saving' && <path d="M12 16v-4.5M10 13.5l2-2 2 2" />}
      {(state === 'offline' || state === 'error') && <path d="M10 11.5l4 4M14 11.5l-4 4" />}
    </svg>
  )
}
