// What /privacy and /terms say, in both languages. It describes what the code does; a line that is no longer true must change
// together with the code, and then POLICY_VERSION (src/policy.ts and swasthyoid/api/m1.py) changes too. LEGAL-PENDING: a draft, not
// yet read by a lawyer; the page says so.
export type LegalSection = { id: string; title: string; body: Array<string | string[]> }; // a list is an array
export type LegalDoc = "privacy" | "terms";

export const LEGAL: Record<LegalDoc, Record<"bn" | "en", LegalSection[]>> = {
  privacy: {
    bn: [
      { id: "short", title: "সংক্ষেপে", body: [[
        "এটি একটি পরীক্ষামূলক অ্যাপ। শুধু বানানো তথ্য দিন, নিজের বা অন্য কারও আসল স্বাস্থ্য তথ্য নয়।",
        "আপনার রেকর্ড কে দেখবেন, তা আপনি ঠিক করেন। অনুমতি যেকোনো সময় বন্ধ করা যায়।",
        "আমরা তথ্য বিক্রি করি না। অ্যাপে বিজ্ঞাপন বা ট্র্যাকার নেই।",
        "ক্লাউড AI বন্ধ থাকে। আপনি নিজে চালু করলে তবেই কিছু পাঠানো হয়।",
      ]] },
      { id: "collect", title: "আমরা কী কী রাখি", body: [[
        "অ্যাকাউন্টের তথ্য: নাম, মোবাইল নম্বর, জন্মতারিখ, লিঙ্গ আর ভাষা।",
        "আপনি যা যোগ করেন: নথির ছবি, ছবি থেকে পড়া লেখা, ওষুধ, পরীক্ষার ফল, মাপ, উপসর্গ, টিকা, অ্যালার্জি, নোট আর অ্যাপয়েন্টমেন্ট।",
        "ব্যবহারের তথ্য: কখন সাইন ইন করা হলো বা রেকর্ড দেখা হলো, কোন ডিভাইস ও ব্রাউজার থেকে, আর তার IP ঠিকানা।",
        "ডাক্তার ও স্বাস্থ্যকর্মীর জন্য: নাম, মোবাইল নম্বর আর ডাক্তারের BMDC নম্বর।",
      ]] },
      { id: "where", title: "তথ্য কোথায় থাকে", body: [
        "এই ডেমোর তথ্য থাকে Hugging Face-এর সার্ভারে, আর ওয়েবসাইটটি চলে Vercel থেকে। দুটোই বিদেশি প্রতিষ্ঠান। ডেমো সার্ভার আবার চালু হলে সব তথ্য মুছে যেতে পারে।",
        ["নাম, মোবাইল নম্বর, নথির ছবি, ছবি থেকে পড়া লেখা আর আপনার নোট এনক্রিপ্ট করে রাখা হয়।",
          "পাসওয়ার্ড এমনভাবে রাখা হয় যে তা আর পড়া যায় না।",
          "জন্মতারিখ, টাইমলাইনের তথ্য আর মাপ ডেটাবেসে থাকে, কিন্তু আলাদা করে এনক্রিপ্ট করা নয়।"],
        "আপনার ডিভাইসে থাকে ভাষা, রং, ডিভাইসের একটি নম্বর আর সাইন ইন রাখার একটি কুকি। অফলাইন কপি চালু করলে রেকর্ডের কিছু অংশও ওই ডিভাইসে থাকে।",
        "ফোনে মনে করানো চালু করলে আমরা ওই ব্রাউজারের একটি ঠিকানা এনক্রিপ্ট করে রাখি। বিজ্ঞপ্তিটি যায় ব্রাউজার কোম্পানির (Google, Microsoft, Mozilla বা Apple) সার্ভার হয়ে। লেখাটি এনক্রিপ্ট করা থাকে, তারা পড়তে পারে না; তবে কখন বিজ্ঞপ্তি গেল তা জানতে পারে। লগআউট করলে ঠিকানাটি মুছে যায়।",
      ] },
      { id: "access", title: "কে দেখতে পারেন", body: [[
        "আপনি নিজে।",
        "যে ডাক্তারকে আপনি অনুমতি দিয়েছেন; শুধু যে অংশের অনুমতি দিয়েছেন, আর যত দিন দিয়েছেন।",
        "আপনার অনুমতি পাওয়া পরিবারের সদস্য বা যত্নকারী।",
        "যে স্বাস্থ্যকর্মীকে আপনি কোড দিয়ে কাজ শুরু করতে দিয়েছেন; শুধু সেই সময়টুকু।",
      ],
      "প্রতিবার দেখা আপনার ‘কে দেখেছেন’ তালিকায় লেখা থাকে। অ্যাডমিন অ্যাকাউন্ট আর কাজের হিসাব দেখেন, আপনার চিকিৎসার তথ্য অ্যাপে দেখতে পান না। তবে যাঁরা সার্ভার চালান, কারিগরি কাজে তাঁদের পক্ষে তথ্যে পৌঁছানো সম্ভব।"] },
      { id: "ai", title: "ক্লাউড AI", body: [
        "দুটি আলাদা পছন্দ আছে: নথির ছবি পড়া, আর রেকর্ড নিয়ে প্রশ্নের উত্তর। দুটোই শুরুতে বন্ধ থাকে, আর যেকোনো সময় বন্ধ করা যায়।",
        ["ছবি পড়া চালু থাকলে নথির ছবি এগুলোর একটিতে যেতে পারে: Google Gemini, Cloudflare Workers AI, Groq বা OpenRouter। নথিতে নাম বা ফোন লেখা থাকলে ছবিতে তা-ও থাকে।",
          "প্রশ্নের উত্তর চালু থাকলে আপনার প্রশ্ন আর রেকর্ডের কিছু তথ্য যায়। আপনার নাম, ফোন আর হেলথ আইডি যায় না।",
          "ফ্রি সেবায় ওই প্রতিষ্ঠান পাঠানো তথ্য রাখতে পারে বা নিজেদের AI উন্নত করতে ব্যবহার করতে পারে।"],
        "কখন কোন প্রতিষ্ঠানে কী পাঠানো হয়েছে, তা ‘কে দেখেছেন’ তালিকায় লেখা থাকে।",
      ] },
      { id: "others", title: "অন্য যেসব সেবা ব্যবহার হয়", body: [[
        "ওষুধ বা পরীক্ষার খোঁজ: নামটি আমাদের সার্ভার থেকে DGHS ও যুক্তরাষ্ট্রের National Library of Medicine-এর সার্ভারে যায়। সঙ্গে আপনার পরিচয় যায় না।",
        "মুখে বলে লেখা: আপনার ব্রাউজার কথাটি তার নিজের কোম্পানির সার্ভারে পাঠাতে পারে।",
        "হাসপাতালের মানচিত্র: লিংকে চাপ দিলে Google Maps খোলে, আর তাদের নিয়ম চলে।",
      ]] },
      { id: "keep", title: "কত দিন রাখা হয়", body: [
        "আপনি অ্যাকাউন্ট না মোছা পর্যন্ত তথ্য থাকে। সাইন ইন ৩০ দিন পর শেষ হয়।",
      ] },
      { id: "yours", title: "ডাউনলোড ও মুছে ফেলা", body: [
        "‘আরও’ পাতা থেকে নিজের তথ্য যেকোনো সময় ডাউনলোড করতে পারেন।",
        "‘পাসওয়ার্ড ও নম্বর’ পাতা থেকে অ্যাকাউন্ট মুছতে পারেন। মত বদলানোর জন্য কিছুদিন সময় থাকে (সাধারণত ১৪ দিন)। তারপর ছবি আর রেকর্ড স্থায়ীভাবে মুছে যায়।",
        "কাজের হিসাবের খাতা (audit log) থেকে যায়। সেখানে আপনার নাম, ফোন বা চিকিৎসার তথ্য থাকে না; থাকে একটি এলোমেলো নম্বর, আর আগের ব্যবহারের সময়, ডিভাইস ও IP ঠিকানা। আগে নেওয়া ব্যাকআপে পুরোনো তথ্য কিছুদিন থাকতে পারে।",
      ] },
      { id: "law", title: "আইনি অংশ", body: [
        "আইন অনুযায়ী আপনার অধিকার, অভিযোগের নিয়ম আর তথ্য রাখার চূড়ান্ত সময়সীমা একজন আইনজীবী দেখার পর এখানে যোগ হবে।",
      ] },
    ],
    en: [
      { id: "short", title: "In short", body: [[
        "This is a trial app. Use made-up data only, not your own or anyone's real health information.",
        "You decide who sees your record, and you can end that permission at any time.",
        "We do not sell data. The app has no advertising and no trackers.",
        "Cloud AI is off. Nothing is sent to it unless you turn it on yourself.",
      ]] },
      { id: "collect", title: "What we keep", body: [[
        "Account details: name, mobile number, date of birth, sex and language.",
        "What you add: photos of documents, the text read from them, medicines, test results, readings, symptoms, vaccinations, allergies, notes and appointments.",
        "Use of the app: when someone signed in or viewed a record, from which device and browser, and its IP address.",
        "For doctors and health workers: name, mobile number, and a doctor's BMDC number.",
      ]] },
      { id: "where", title: "Where it is kept", body: [
        "This demo's data is on a server at Hugging Face, and the website is served by Vercel. Both are foreign companies. All data may be wiped when the demo server restarts.",
        ["Your name, mobile number, document photos, the text read from them and your notes are stored encrypted.",
          "Your password is stored in a form that cannot be read back.",
          "Your date of birth, timeline entries and readings are in the database without separate encryption."],
        "Your device keeps the language, the colours, a device number and a cookie that keeps you signed in. If you turn on the offline copy, part of your record is kept on that device too.",
        "If you turn on reminders on your phone, we keep an address of that browser, encrypted. The notification passes through the browser maker's servers (Google, Microsoft, Mozilla or Apple). They can't read the text, which is encrypted, but they can see when one was sent. The address is deleted when you sign out.",
      ] },
      { id: "access", title: "Who can see it", body: [[
        "You.",
        "A doctor you gave permission to: only the parts you allowed, only for the time you allowed.",
        "A family member or carer you approved.",
        "A health worker you let start a session with a code, only while it lasts.",
      ],
      "Every view is written in your access history. An administrator sees accounts and the activity log, not your medical information in the app. The people who run the server could reach the data for technical work."] },
      { id: "ai", title: "Cloud AI", body: [
        "There are two separate choices: reading document photos, and answering questions about your record. Both start switched off and can be switched off again at any time.",
        ["With photo reading on, photos of a document may go to one of these: Google Gemini, Cloudflare Workers AI, Groq or OpenRouter. A name or phone number written on the paper is in the photo too.",
          "With questions on, your question and some facts from your record are sent. Your name, phone and Health ID are not.",
          "On a free service, that company may keep what is sent or use it to improve its AI."],
        "Your access history says when something was sent, what it was, and to which company.",
      ] },
      { id: "others", title: "Other services the app uses", body: [[
        "Looking up a medicine or a test: our server sends the name to servers of DGHS and the US National Library of Medicine. Nothing that identifies you goes with it.",
        "Speaking instead of typing: your browser may send what you say to its own maker's servers.",
        "Hospital map: the link opens Google Maps, where their rules apply.",
      ]] },
      { id: "keep", title: "How long it is kept", body: [
        "Your data stays until you delete your account. A sign-in ends after 30 days.",
      ] },
      { id: "yours", title: "Downloading and deleting", body: [
        "You can download your data at any time from the More page.",
        "You can delete your account from the Password and number page. There is some time to change your mind (usually 14 days). After that the photos and the record are deleted for good.",
        "The activity log stays. It does not hold your name, phone or medical information; it holds a random number, with the time, device and IP address of earlier use. Backups made before may hold old data for a while.",
      ] },
      { id: "law", title: "Legal part", body: [
        "Your rights under the law, how to complain, and the final time limits will be added here after a lawyer has reviewed them.",
      ] },
    ],
  },
  terms: {
    bn: [
      { id: "what", title: "অ্যাপটি কী", body: [
        "SwasthyoID নিজের প্রেসক্রিপশন আর রিপোর্ট এক জায়গায় রাখার একটি পরীক্ষামূলক অ্যাপ। এখন শুধু বানানো তথ্য দিয়ে ব্যবহার করুন।",
      ] },
      { id: "notAdvice", title: "এটি চিকিৎসা পরামর্শ নয়", body: [
        "অ্যাপটি রোগ নির্ণয় করে না, ওষুধ বা মাত্রা ঠিক করে দেয় না। কোনো ওষুধ শুরু, বন্ধ বা বদল করার আগে ডাক্তার বা ফার্মাসিস্টের সঙ্গে কথা বলুন।",
        "জরুরি অবস্থায় অ্যাপের জন্য অপেক্ষা না করে ৯৯৯ নম্বরে ফোন করুন বা কাছের হাসপাতালে যান।",
      ] },
      { id: "account", title: "আপনার অ্যাকাউন্ট", body: [[
        "নিজের মোবাইল নম্বর ব্যবহার করুন। নম্বরটি সত্যিই আপনার কি না, অ্যাপ এখন তা যাচাই করে না।",
        "পাসওয়ার্ড কাউকে দেবেন না। রোগীর পাসওয়ার্ড ভুলে গেলে তা ফেরানোর উপায় নেই।",
        "অন্যের ফোনে ব্যবহার করলে কাজ শেষে লগ আউট করুন।",
      ]] },
      { id: "content", title: "আপনি যা যোগ করেন", body: [[
        "শুধু সেই নথি দিন, যা দেওয়ার অধিকার আপনার আছে।",
        "ছবি থেকে পড়া লেখায় ভুল থাকতে পারে। নিশ্চিত করার আগে মূল কাগজের সঙ্গে মিলিয়ে নিন।",
      ]] },
      { id: "staff", title: "ডাক্তার ও স্বাস্থ্যকর্মী", body: [
        "ডাক্তার ও স্বাস্থ্যকর্মী অ্যাডমিনের অনুমোদনের পর কাজ শুরু করতে পারেন। রোগীর তথ্য শুধু তাঁর সেবার জন্য দেখা যাবে, অন্য কোনো কাজে নয়।",
      ] },
      { id: "dont", title: "যা করা যাবে না", body: [[
        "অন্যের অ্যাকাউন্ট বা রেকর্ডে ঢোকার চেষ্টা।",
        "অন্যের নামে অ্যাকাউন্ট খোলা বা ভুয়া পরিচয় দেওয়া।",
        "অ্যাপের কাজে বাধা দেওয়া বা অনুমতি ছাড়া তথ্য সংগ্রহ করা।",
      ]] },
      { id: "available", title: "সব সময় চালু থাকার নিশ্চয়তা নেই", body: [
        "ডেমো যেকোনো সময় বন্ধ হতে পারে, তথ্যও মুছে যেতে পারে। দরকারি কাগজের মূল কপি নিজের কাছে রাখুন।",
        "ওষুধের রিমাইন্ডার সময়মতো না-ও আসতে পারে। জরুরি ওষুধের জন্য শুধু এর ওপর ভরসা করবেন না।",
      ] },
      { id: "end", title: "ব্যবহার বন্ধ করা", body: [
        "আপনি যেকোনো সময় অ্যাকাউন্ট মুছতে পারেন। নিয়ম ভাঙলে ডাক্তার বা স্বাস্থ্যকর্মীর অ্যাকাউন্ট অ্যাডমিন বন্ধ করতে পারেন।",
      ] },
      { id: "law", title: "আইনি অংশ", body: [
        "দায়, প্রযোজ্য আইন আর বিরোধ মেটানোর নিয়ম একজন আইনজীবী দেখার পর এখানে যোগ হবে।",
      ] },
    ],
    en: [
      { id: "what", title: "What the app is", body: [
        "SwasthyoID is a trial app for keeping your prescriptions and reports in one place. For now, use it with made-up data only.",
      ] },
      { id: "notAdvice", title: "It is not medical advice", body: [
        "The app does not diagnose and does not choose a medicine or a dose. Talk to a doctor or pharmacist before you start, stop or change a medicine.",
        "In an emergency do not wait for the app: call 999 or go to the nearest hospital.",
      ] },
      { id: "account", title: "Your account", body: [[
        "Use your own mobile number. The app does not check today whether the number is really yours.",
        "Do not give anyone your password. A patient's forgotten password cannot be recovered.",
        "On someone else's phone, log out when you are done.",
      ]] },
      { id: "content", title: "What you add", body: [[
        "Add only documents you have the right to add.",
        "Text read from a photo can be wrong. Compare it with the paper before you confirm it.",
      ]] },
      { id: "staff", title: "Doctors and health workers", body: [
        "Doctors and health workers can start only after an administrator approves them. A patient's information may be viewed for that patient's care and for nothing else.",
      ] },
      { id: "dont", title: "What is not allowed", body: [[
        "Trying to get into another person's account or record.",
        "Opening an account in someone else's name or giving a false identity.",
        "Disturbing the service, or collecting data without permission.",
      ]] },
      { id: "available", title: "No promise that it is always on", body: [
        "The demo can stop at any time and its data can be wiped. Keep the original of every important paper.",
        "A medicine reminder may not arrive on time. Do not rely on it alone for a critical medicine.",
      ] },
      { id: "end", title: "Stopping", body: [
        "You can delete your account at any time. An administrator can suspend a doctor's or health worker's account that breaks these rules.",
      ] },
      { id: "law", title: "Legal part", body: [
        "Liability, the law that applies and how disputes are settled will be added here after a lawyer has reviewed them.",
      ] },
    ],
  },
};
