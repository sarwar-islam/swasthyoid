# Bangla UI copy for review

Generated from `web/src/i18n/strings.ts` and `strings.public.ts` (1824 strings). Do not edit the strings here: reviewers mark the
**Review** column (OK, or the suggested Bangla), and the changes are made in `strings.ts`, then this file is generated again.

- **Native-language review:** every row. Plain, polite Bangla (আপনি form) for patients with low literacy; no ASCII digits
  (numbers are filled in at run time in Bangla digits); placeholders in braces, such as `{name}`, stay as they are.
- **Clinical review (clinical reviewer, FRD question 7):** rows in the groups `emergency`, `vitals`, `triage`, `firstAid`,
  `rem`, `alarm`, `al`, `th`, `reviewer` and any row that tells a patient what to do about their health. Clinical messages shown from the
  server (escalation, red flags, rule explanations, first-aid cards) are not here: they come from the reviewer-approved M6 registry and
  `web/src/content/reviewerPending.ts`, and stay REVIEWER-PENDING until signed off.
- Brand and technical terms kept in Latin script on purpose: SwasthyoID, Health ID, SID, QR, SMS, OTP, BMDC, OCR, mmHg, mmol/L.

## Groups

[`app`](#app) (2) · [`a11y`](#a11y) (10) · [`lang`](#lang) (2) · [`theme`](#theme) (4) · [`emergency`](#emergency) (11) · [`land`](#land) (78) · [`legal`](#legal) (6) · [`demo`](#demo) (2) · [`cap`](#cap) (8) · [`aud`](#aud) (6) · [`idle`](#idle) (3) · [`common`](#common) (9) · [`home`](#home) (51) · [`doc`](#doc) (4) · [`status`](#status) (6) · [`tl`](#tl) (52) · [`prov`](#prov) (4) · [`reviewer`](#reviewer) (1) · [`notFound`](#notFound) (2) · [`crash`](#crash) (3) · [`problem`](#problem) (1) · [`portal`](#portal) (10) · [`login`](#login) (43) · [`err`](#err) (105) · [`more`](#more) (30) · [`sessions`](#sessions) (8) · [`nav`](#nav) (20) · [`cmd`](#cmd) (8) · [`logout`](#logout) (4) · [`hs`](#hs) (17) · [`vac`](#vac) (20) · [`sym`](#sym) (16) · [`told`](#told) (15) · [`own`](#own) (23) · [`ml`](#ml) (9) · [`vn`](#vn) (10) · [`tr`](#tr) (14) · [`rc`](#rc) (27) · [`2fa`](#2fa) (30) · [`vitals`](#vitals) (36) · [`apt`](#apt) (29) · [`dapt`](#dapt) (27) · [`inbox`](#inbox) (27) · [`cat`](#cat) (9) · [`consent`](#consent) (38) · [`ask`](#ask) (26) · [`history`](#history) (18) · [`say`](#say) (9) · [`listen`](#listen) (3) · [`off`](#off) (24) · [`capture`](#capture) (21) · [`q`](#q) (5) · [`docpage`](#docpage) (11) · [`verify`](#verify) (9) · [`reading`](#reading) (95) · [`f`](#f) (27) · [`cloud`](#cloud) (3) · [`me`](#me) (10) · [`records`](#records) (3) · [`account`](#account) (15) · [`del`](#del) (14) · [`triage`](#triage) (8) · [`pc`](#pc) (5) · [`med`](#med) (26) · [`lt`](#lt) (8) · [`vf`](#vf) (19) · [`firstAid`](#firstAid) (2) · [`rem`](#rem) (45) · [`ph`](#ph) (56) · [`push`](#push) (14) · [`stk`](#stk) (10) · [`cal`](#cal) (4) · [`profile`](#profile) (20) · [`bg`](#bg) (13) · [`dstatus`](#dstatus) (7) · [`req`](#req) (15) · [`open`](#open) (3) · [`bar`](#bar) (7) · [`ws`](#ws) (6) · [`sum`](#sum) (23) · [`chk`](#chk) (20) · [`srch`](#srch) (4) · [`al`](#al) (19) · [`cred`](#cred) (11) · [`dview`](#dview) (1) · [`care`](#care) (22) · [`rule`](#rule) (49) · [`card`](#card) (12) · [`content`](#content) (2) · [`fam`](#fam) (49) · [`over`](#over) (9) · [`vs`](#vs) (25) · [`bgr`](#bgr) (16) · [`cr`](#cr) (19) · [`catalog`](#catalog) (16) · [`audit`](#audit) (24) · [`staff`](#staff) (15) · [`role`](#role) (6) · [`met`](#met) (33) · [`qr`](#qr) (8) · [`pqr`](#pqr) (12) · [`th`](#th) (13)

## app

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `app.name` | SwasthyoID | SwasthyoID |  |
| `app.synthetic` | শুধু সিনথেটিক ডেটা · চিকিৎসা পরামর্শ নয় | Synthetic data only · not medical advice |  |

## a11y

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `a11y.skip` | মূল অংশে যান | Skip to main content |  |
| `a11y.settings` | দেখার সুবিধা | Accessibility |  |
| `a11y.text` | লেখার মাপ | Text size |  |
| `a11y.text.normal` | সাধারণ | Normal |  |
| `a11y.text.large` | বড় | Large |  |
| `a11y.text.larger` | আরও বড় | Larger |  |
| `a11y.contrast` | লেখা আরও স্পষ্ট করুন | Stronger contrast |  |
| `a11y.kept` | যা বেছে নেবেন, এই ডিভাইসে তা মনে থাকবে। | Your choice is remembered on this device. |  |
| `a11y.done` | হয়েছে | Done |  |
| `a11y.mainNav` | প্রধান মেনু | Main menu |  |

## lang

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `lang.switch` | English | বাংলা |  |
| `lang.switchLabel` | ভাষা বদলান: English | Change language: বাংলা |  |

## theme

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `theme.label` | রং | Theme |  |
| `theme.system` | ডিভাইস অনুযায়ী | Device |  |
| `theme.light` | হালকা | Light |  |
| `theme.dark` | গাঢ় | Dark |  |

## emergency

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `emergency.bar` | জরুরি সাহায্য · ৯৯৯ | Emergency help · 999 |  |
| `emergency.title` | জরুরি সাহায্য | Emergency help |  |
| `emergency.call` | ৯৯৯-এ ফোন করুন | Call 999 |  |
| `emergency.open` | জরুরি কার্ড খুলুন | Open the emergency card |  |
| `emergency.firstAid` | প্রাথমিক চিকিৎসার কার্ড দেখুন | View first-aid cards |  |
| `emergency.seekCare` | নিকটস্থ স্বাস্থ্যকেন্দ্রে যোগাযোগ করুন। | Contact your nearest health facility. |  |
| `emergency.other` | জরুরি না হলে | If it isn't an emergency |  |
| `emergency.healthLine` | সরকারি স্বাস্থ্য বাতায়নে ফোন করে স্বাস্থ্যের বিষয়ে কথা বলতে পারেন। প্রাণের ঝুঁকি মনে হলে আগে ৯৯৯। | You can call Shasthyo Batayon, the government's health line, to talk about a health problem. If a life may be at risk, call 999 first. |  |
| `emergency.call16263` | ১৬২৬৩-এ ফোন করুন | Call 16263 |  |
| `emergency.nearbyWhat` | কাছের হাসপাতাল মানচিত্রে খুঁজুন। Google Maps খুলবে আর আপনি কোথায় আছেন জানতে চাইতে পারে। আপনার রেকর্ডের কিছুই সেখানে যায় না। | Look for a nearby hospital on a map. This opens Google Maps, which may ask where you are. Nothing from your record goes there. |  |
| `emergency.nearby` | কাছের হাসপাতাল খুঁজুন | Find a nearby hospital |  |

## land

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `land.hero` | আপনার প্রেসক্রিপশন আর রিপোর্ট, এক জায়গায়, আপনার নিয়ন্ত্রণে | Your prescriptions and reports, in one place, under your control |  |
| `land.title` | প্রেসক্রিপশন ও রিপোর্ট এক জায়গায় | Prescriptions and reports in one place |  |
| `land.desc` | প্রেসক্রিপশন আর রিপোর্টের ছবি তুলে এক জায়গায় রাখুন। আপনি অনুমতি দিলে তবেই ডাক্তার দেখেন। পরীক্ষামূলক সংস্করণ, শুধু বানানো তথ্য। | Keep photos of your prescriptions and reports in one place. A doctor sees them only when you allow it. A prototype, for made-up data only. |  |
| `land.ogAlt` | SwasthyoID-এর নৌকার চিহ্ন ও লেখা: আপনার স্বাস্থ্যের কাগজ, এক জায়গায় | The SwasthyoID paper boat and the words: Your health papers, in one place |  |
| `land.lead` | কাগজের প্রেসক্রিপশন ও রিপোর্টের ছবি তুলুন। যাচাইয়ের পর সেগুলো আপনার টাইমলাইনে থাকে, আর আপনি অনুমতি দিলে তবেই ডাক্তার দেখতে পান। | Take photos of your paper prescriptions and reports. Once checked, they stay on your timeline, and a doctor sees them only when you allow it. |  |
| `land.login` | লগইন | Sign in |  |
| `land.myPage` | আমার পাতা | My page |  |
| `land.areDoctor` | আপনি কি ডাক্তার? | Are you a doctor? |  |
| `land.how` | কীভাবে কাজ করে | How it works |  |
| `land.step1` | প্রেসক্রিপশন বা রিপোর্টের ছবি তুলুন। | Take a photo of a prescription or report. |  |
| `land.step2` | আপনি বা একজন যাচাইকারী লেখাগুলো মিলিয়ে দেখেন। না মিলিয়ে কিছুই টাইমলাইনে যায় না। | You or a verifier check what was read. Nothing reaches your timeline unchecked. |  |
| `land.step3` | আপনি কোড বা QR দিয়ে অনুমতি দিলে ডাক্তার আপনার সারাংশ দেখেন। | When you allow it with a code or QR, the doctor sees your summary. |  |
| `land.can` | আপনি যা করতে পারবেন | What you can do |  |
| `land.can.timeline` | সব প্রেসক্রিপশন ও রিপোর্ট তারিখ অনুযায়ী এক টাইমলাইনে। | Every prescription and report on one timeline, by date. |  |
| `land.can.consent` | কে দেখতে পারবে আপনি ঠিক করেন, যেকোনো সময় বাতিল করেন। | You decide who can see it, and you can take that back any time. |  |
| `land.can.vitals` | বাসায় মাপা রক্তচাপ ও রক্তে শর্করা লিখে রাখুন। | Keep the blood pressure and blood glucose you measure at home. |  |
| `land.yours` | আপনার তথ্য, আপনার সিদ্ধান্ত | Your data, your decision |  |
| `land.yours.consent` | আপনার কোড বা QR ছাড়া কোনো ডাক্তার আপনার রেকর্ড দেখতে পারেন না। | No doctor can see your record without your code or QR. |  |
| `land.yours.consentEmergency` | আপনার কোড বা QR ছাড়া কোনো ডাক্তার আপনার রেকর্ড দেখতে পারেন না। জরুরি অবস্থায় শুধু আপনার তৈরি জরুরি কার্ডটি দেখা যেতে পারে, আর আপনাকে জানানো হয়। | No doctor can see your record without your code or QR. In an emergency, only the emergency card you set up may be seen, and you are told. |  |
| `land.yours.revoke` | যেকোনো সময় অনুমতি বাতিল করতে পারেন। | You can take back a permission any time. |  |
| `land.yours.history` | কে কখন আপনার রেকর্ড দেখেছে, আপনি দেখতে পান। | You can see who looked at your record, and when. |  |
| `land.yours.reported` | নিজে মাপা রিডিং সবসময় ‘রোগীর নিজের দেওয়া’ হিসেবে দেখায়। | Readings you measure yourself always show as patient-reported. |  |
| `land.doctors` | ডাক্তারদের জন্য | For doctors |  |
| `land.doctors.text` | BMDC যাচাইয়ের পর, রোগীর অনুমতিতে তাঁর টাইমলাইন ও সারাংশ দেখুন। সারাংশের প্রতিটি বাক্যের উৎস দেখা যায়। | Once your BMDC registration is checked, see a patient's timeline and summary with their permission. Every summary sentence shows where it came from. |  |
| `land.doctors.go` | ডাক্তার হিসেবে লগইন | Sign in as a doctor |  |
| `land.prototype` | এটি একটি প্রোটোটাইপ। এখানে শুধু সিনথেটিক (বানানো) তথ্য দিন। এটি রোগনির্ণয় বা চিকিৎসা পরামর্শ নয়। | This is a prototype. Enter synthetic (made-up) data only. It is not a diagnosis or medical advice. |  |
| `land.staff` | কর্মীদের লগইন | Staff sign-in |  |
| `land.staff.verifier` | যাচাইকারী / স্বাস্থ্যকর্মী | Verifier / health worker |  |
| `land.staff.console` | রিভিউয়ার ও অ্যাডমিন | Reviewer and admin |  |
| `land.demo` | লগইন ছাড়া ডেমো দেখুন | See the demo, no sign-in |  |
| `land.sample.medicine` | নমুনা ট্যাবলেট ‘ক’ | Sample tablet A |  |
| `land.sample.test` | নমুনা রক্ত পরীক্ষা | Sample blood test |  |
| `land.sample.reading` | বাসায় মাপা রক্তচাপ | Blood pressure measured at home |  |
| `land.who` | কে মিলিয়ে দেখেন, আর কী দেখতে পান | Who checks the papers, and what they can see |  |
| `land.who.you.t` | আপনি নিজে | You |  |
| `land.who.you` | ছবি থেকে পড়া লেখা কাগজের সঙ্গে মিলিয়ে নেন। টাইমলাইনে তখন লেখা থাকে যে আপনি মিলিয়েছেন। | You compare what was read with your paper. The timeline then says that you checked it. |  |
| `land.who.verifier.t` | যাচাইকারী বা স্বাস্থ্যকর্মী | A verifier or health worker |  |
| `land.who.verifier` | অ্যাডমিন অনুমোদন দেওয়ার পর কাজ করতে পারেন। আপনি কোড দিলে তবেই আপনার নথি দেখেন, আর শুধু সেই সময়টুকু। | Can work only after an admin approves them. They see your documents only when you give them a code, and only for that session. |  |
| `land.who.doctor.t` | ডাক্তার | A doctor |  |
| `land.who.doctor` | আগে BMDC নিবন্ধন যাচাই করা হয়। তারপর আপনি যে অংশের অনুমতি দেন, যত দিনের জন্য দেন, শুধু সেটুকু দেখেন। | Their BMDC registration is checked first. Then they see only the parts you allow, for as long as you allow. |  |
| `land.who.admin.t` | অ্যাডমিন | An admin |  |
| `land.who.admin` | অ্যাকাউন্ট অনুমোদন করেন আর কাজের হিসাব দেখেন। অ্যাপে আপনার চিকিৎসার তথ্য দেখতে পান না। | Approves accounts and looks at the activity log. The app does not show them your medical information. |  |
| `land.who.apply` | যাচাইকারী হিসেবে আবেদন করুন | Apply to be a verifier |  |
| `land.faq` | সাধারণ প্রশ্ন | Common questions |  |
| `land.faq.real.q` | আমার আসল কাগজ কি এখানে দিতে পারি? | Can I add my real papers here? |  |
| `land.faq.real` | না। এটি পরীক্ষামূলক সংস্করণ। শুধু বানানো তথ্য দিন। | No. It is still being tried out, so use made-up information only. |  |
| `land.faq.see.q` | ডাক্তার কি আমাকে না জানিয়ে দেখতে পারেন? | Can a doctor look without my knowing? |  |
| `land.faq.unclear.q` | হাতের লেখা পড়া না গেলে কী হয়? | What if the handwriting cannot be read? |  |
| `land.faq.unclear` | অ্যাপ আন্দাজ করে না। শব্দটি অস্পষ্ট বলে দেখায়, আর আপনি কাগজ দেখে ঠিক করে দেন। | The app does not guess. It marks the word as unclear, and you correct it from the paper. |  |
| `land.faq.advice.q` | অ্যাপ কি রোগ বা ওষুধ নিয়ে পরামর্শ দেয়? | Does the app give advice about illness or medicine? |  |
| `land.faq.advice` | না। এটি কাগজ গুছিয়ে রাখে। ওষুধ শুরু, বন্ধ বা বদলের কথা ডাক্তারের সঙ্গে বলুন। | No. It keeps your papers in order. Talk to a doctor about starting, stopping or changing a medicine. |  |
| `land.faq.password.q` | পাসওয়ার্ড ভুলে গেলে? | What if I forget my password? |  |
| `land.faq.password` | এখন ভুলে যাওয়া পাসওয়ার্ড ফেরত পাওয়ার উপায় নেই। পাসওয়ার্ডটি নিরাপদ জায়গায় লিখে রাখুন। | There is no way to get a forgotten password back for now. Write it down and keep it somewhere safe. |  |
| `land.faq.delete.q` | অ্যাকাউন্ট মুছতে চাইলে? | What if I want to delete my account? |  |
| `land.faq.delete` | অ্যাপের ভেতর থেকেই মুছতে পারেন। মত বদলানোর জন্য কিছুদিন সময় থাকে, তারপর ছবি আর রেকর্ড স্থায়ীভাবে মুছে যায়। | You can delete it inside the app. There are some days to change your mind; then the photos and records are gone for good. |  |
| `land.about` | এই প্রকল্প নিয়ে | About this project |  |
| `land.about.text` | SwasthyoID একটি পরীক্ষামূলক প্রকল্প। কাগজের প্রেসক্রিপশন হারিয়ে গেলে বা ডাক্তার বদলালে আগের তথ্য পাওয়া কঠিন হয়। আমরা দেখতে চাই, রোগীর হাতে নিয়ন্ত্রণ রেখে তা কীভাবে সহজ করা যায়। | SwasthyoID is an experimental project. When paper prescriptions are lost or the doctor changes, earlier information is hard to find. We want to see how that can be made easier while the patient stays in control. |  |
| `land.about.operator` | পরিচালনায় | Run by |  |
| `land.about.team` | দলে আছেন | The team |  |
| `land.contact` | যোগাযোগ | Contact |  |
| `land.dev` | সব পোর্টাল (ডেভেলপমেন্ট) | All portals (development) |  |
| `land.step1.t` | ছবি তুলুন | Take a photo |  |
| `land.step2.t` | একজন মানুষ যাচাই করেন | A person checks it |  |
| `land.step3.t` | আপনি অনুমতি দেন | You allow access |  |
| `land.trust.lead` | আপনার রেকর্ড কে দেখবে, তা আপনি ঠিক করেন। সিস্টেম সেই নিয়মেই চলে। | You decide who sees your record. The system follows that rule. |  |
| `land.trust.verify` | আপলোড করা নথি আপনি বা একজন যাচাইকারী মিলিয়ে দেখার পরেই টাইমলাইনে যায়। কে মিলিয়েছেন তা লেখা থাকে। | Uploaded documents reach your timeline only after you or a verifier check them. Each entry says who did. |  |
| `land.trust.audit` | প্রতিবার দেখা আপনার অনুমতি মেনে হয়, আর তার রেকর্ড রাখা হয়। | Every view follows your permission and is recorded. |  |
| `land.preview` | নমুনা (ডেমো) · বানানো তথ্য | Preview (demo) · made-up data |  |
| `land.preview.doctor` | ডা. সিনথেটিক চিকিৎসক | Dr. Synthetic Physician |  |
| `land.preview.allowed` | আপনার অনুমতিতে দেখছেন | Viewing with your permission |  |
| `land.footerNav` | পাতার লিংক | Page links |  |
| `land.nav` | পাতার অংশ | Page sections |  |
| `land.forPatients` | রোগীদের জন্য | For patients |  |
| `land.privacy` | গোপনীয়তা | Privacy |  |
| `land.create` | রোগী অ্যাকাউন্ট খুলুন | Create patient account |  |
| `land.doctors.apply` | ডাক্তার হিসেবে আবেদন করুন | Apply for doctor access |  |
| `land.menu` | মেনু | Menu |  |
| `land.toTop` | উপরে যান | Back to top |  |

## legal

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `legal.privacy` | গোপনীয়তা নীতি | Privacy policy |  |
| `legal.privacy.desc` | SwasthyoID কী তথ্য রাখে, কোথায় রাখে, কে দেখতে পারেন আর কীভাবে মুছবেন। খসড়া, এখনো আইনজীবী দেখেননি। | What SwasthyoID keeps, where, who can see it and how to delete it. A draft that no lawyer has read yet. |  |
| `legal.terms` | ব্যবহারের শর্ত | Terms of use |  |
| `legal.terms.desc` | SwasthyoID ব্যবহারের নিয়ম। পরীক্ষামূলক অ্যাপ, শুধু বানানো তথ্যের জন্য। খসড়া, এখনো আইনজীবী দেখেননি। | The rules for using SwasthyoID, a prototype for made-up data only. A draft that no lawyer has read yet. |  |
| `legal.draft` | খসড়া, আইনি পর্যালোচনা বাকি। | Draft, pending legal review. |  |
| `legal.version` | সংস্করণ: {version} | Version: {version} |  |

## demo

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `demo.title` | ডেমো: রোগী ও ডাক্তারের চোখে | Demo: as a patient and as a doctor |  |
| `demo.desc` | লগইন ছাড়া দেখুন SwasthyoID কীভাবে কাজ করে: কাগজের ছবি থেকে ডাক্তারের পাতা পর্যন্ত। সব তথ্য বানানো। | See how SwasthyoID works without signing in: from a photo of a paper to the doctor's page. All of it is made up. |  |

## cap

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cap.timeline.t` | এক টাইমলাইন | One timeline |  |
| `cap.records.t` | মেডিকেল রেকর্ড | Medical records |  |
| `cap.records` | প্রতিটি নথি আর তার যাচাইয়ের অবস্থা এক তালিকায়। | Every document and its review status in one list. |  |
| `cap.summary.t` | স্বাস্থ্য সারাংশ | Health summary |  |
| `cap.summary` | যাচাই করা ওষুধ, ল্যাবের ফল আর ফলো-আপ এক নজরে। | Verified medicines, lab results and follow-ups at a glance. |  |
| `cap.consent.t` | অনুমতি আপনার হাতে | Consent in your hands |  |
| `cap.vitals.t` | বাসায় মাপা রিডিং | Home readings |  |
| `cap.history.t` | কে দেখেছে | Access history |  |

## aud

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `aud.p1` | প্রেসক্রিপশন আর রিপোর্ট এক জায়গায় গুছিয়ে রাখুন। | Keep prescriptions and reports organised in one place. |  |
| `aud.p2` | যাচাই করা রেকর্ড দেখুন, উৎসসহ। | Review your verified records, with their sources. |  |
| `aud.p3` | কে আপনার স্বাস্থ্য তথ্য দেখবে, আপনি ঠিক করুন। | Decide who can see your health information. |  |
| `aud.d1` | শুধু রোগীর অনুমতিতে তাঁর তথ্য দেখুন। | See a patient's information only with their permission. |  |
| `aud.d2` | যাচাই করা রেকর্ড আর সারাংশ দেখুন, প্রতিটি বাক্যের উৎসসহ। | Review verified records and summaries, each sentence with its source. |  |
| `aud.d3` | অ্যাক্সেসের আগে আপনার BMDC নিবন্ধন যাচাই করা হয়। | Your BMDC registration is checked before you get access. |  |

## idle

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `idle.title` | আপনি কি এখনো আছেন? | Are you still there? |  |
| `idle.body` | কিছুক্ষণ ধরে এখানে কোনো কাজ হয়নি। আপনার তথ্যের নিরাপত্তায় এক মিনিটের মধ্যে লগআউট হয়ে যাবে। | Nothing has happened here for a while. To keep your information safe, you will be signed out within a minute. |  |
| `idle.stay` | লগইন রাখুন | Stay signed in |  |

## common

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `common.loading` | লোড হচ্ছে… | Loading… |  |
| `common.error` | কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন। | Something went wrong. Try again. |  |
| `common.retry` | আবার চেষ্টা করুন | Try again |  |
| `common.copyFailed` | কপি করা যায়নি। নম্বরটি স্ক্রিন থেকে পড়ে নিন। | Could not copy. Read the number from the screen. |  |
| `common.cancel` | না, ফিরে যান | No, go back |  |
| `common.signOut` | লগআউট | Sign out |  |
| `common.page` | পাতা {n} | Page {n} |  |
| `common.mockMode` | ডেমো মোড: সব তথ্য কাল্পনিক। কোড {code} | Demo mode: all data is synthetic. Code {code} |  |
| `common.reasonRequired` | কারণ লিখুন। | Write a reason. |  |

## home

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `home.copied` | কপি হয়েছে | Copied |  |
| `home.welcome` | স্বাগতম, {name} | Welcome, {name} |  |
| `home.healthId` | আপনার Health ID | Your Health ID |  |
| `home.healthIdNote` | ডাক্তার আপনার রেকর্ড দেখতে চাইলে এই নম্বরটি বলুন। | Tell a doctor this number when they ask to see your record. |  |
| `home.copy` | নম্বর কপি করুন | Copy number |  |
| `home.healthIdMissing` | Health ID এখন দেখানো যাচ্ছে না। | Your Health ID can't be shown right now. |  |
| `home.todo` | আপনার করণীয় | To do |  |
| `home.toVerify` | যাচাই বাকি নথি: {n} | Documents to check: {n} |  |
| `home.toConsent` | অপেক্ষায় থাকা অনুরোধ: {n} | Requests waiting: {n} |  |
| `home.nothing` | এখন কিছু করার নেই। | Nothing to do right now. |  |
| `home.capture` | নতুন নথি তুলুন | Capture a new document |  |
| `home.captureHint` | ছবি তুলুন বা ফাইল দিন | Take a photo or choose a file |  |
| `home.compare` | ছবির সাথে মিলিয়ে দেখুন | Compare it with the photo |  |
| `home.recent` | আপনার টাইমলাইন | Your timeline |  |
| `home.care` | প্রতিদিনের যত্ন | Everyday care |  |
| `home.care.vitals` | মাপ লিখুন | Add a reading |  |
| `home.quick.share` | ডাক্তারকে দেখান | Share with a doctor |  |
| `home.overview` | আপনার মাপগুলো | Your readings |  |
| `home.before` | আগের বার: | Before that: |  |
| `home.noReading` | এখনো কোনো মাপ লেখা হয়নি। | No reading yet. |  |
| `home.addReading` | মাপ লিখুন | Add a reading |  |
| `home.medicines` | আজকের ওষুধ | Medicines today |  |
| `home.med.none` | প্রেসক্রিপশন তুলে মিলিয়ে নিলে এখান থেকে ওষুধের রিমাইন্ডার চালু করতে পারবেন। | Add a prescription and check it. You can then switch on medicine reminders here. |  |
| `home.med.proposed` | {n}টি ওষুধের রিমাইন্ডার আপনার সম্মতির অপেক্ষায়। | Medicine reminders waiting for your OK: {n} |  |
| `home.med.review` | দেখে চালু করুন | Review and switch on |  |
| `home.med.how` | যেমন লেখা আছে: | As written: |  |
| `home.med.setTime` | মনে করানোর সময় বসান | Set a reminder time |  |
| `home.med.next` | পরের সময়: আজ {time} | Next: today at {time} |  |
| `home.med.tomorrow` | পরের সময়: কাল {time} | Next: tomorrow at {time} |  |
| `home.med.gone` | আজ {n}টি সময় পেরিয়েছে, কিছু লেখা হয়নি। | Times passed today with nothing noted: {n} |  |
| `home.med.all` | সব রিমাইন্ডার | All reminders |  |
| `home.visits` | সামনে ডাক্তার দেখানো | Upcoming doctor visits |  |
| `home.visits.none` | মিলিয়ে নেওয়া প্রেসক্রিপশনে আবার দেখানোর তারিখ থাকলে এখানে আসবে। | When a checked prescription has a follow-up date, it shows here. |  |
| `home.visits.noDoctor` | ডাক্তারের নাম লেখা নেই | No doctor's name written |  |
| `home.visits.note` | তারিখটি প্রেসক্রিপশনে লেখা। এটি সিরিয়াল বা বুকিং নয়; ডাক্তারের চেম্বারে জেনে নিন। | This date is written on your prescription. It isn't a booking, so check with the doctor's chamber. |  |
| `home.papers` | সাম্প্রতিক নথি | Recent documents |  |
| `home.papers.none` | এখনো কোনো নথি নেই। প্রেসক্রিপশন বা রিপোর্টের ছবি তুললে এখানে থাকবে। | No documents yet. Photos of your prescriptions and reports will be kept here. |  |
| `home.papers.added` | তোলা হয়েছে {date} | Added {date} |  |
| `home.papers.show` | ছবি দেখুন | Show photo |  |
| `home.papers.hide` | ছবি লুকান | Hide photo |  |
| `home.papers.all` | সব নথি দেখুন | See all documents |  |
| `home.timeline.all` | পুরো টাইমলাইন দেখুন | See the whole timeline |  |
| `home.em` | জরুরি তথ্য | Emergency information |  |
| `home.em.off` | রক্তের গ্রুপ ও জরুরি যোগাযোগ রাখা, আর কে কী দেখবে তা বাছাই করার ব্যবস্থা এখনো চালু হয়নি। | Keeping your blood group and emergency contacts, and choosing who sees them, isn't switched on yet. |  |
| `home.em.unknown` | জানা নেই | Not known |  |
| `home.em.shown` | জরুরি কার্ডে দেখা যাবে | Shown on the emergency card |  |
| `home.em.hidden` | কেউ দেখবে না | Hidden |  |
| `home.em.choose` | কী দেখা যাবে বাছুন | Choose what is shown |  |
| `home.who.stop` | দেখা বন্ধ করুন বা বদলান | Stop or change access |  |
| `home.who.all` | পুরো ইতিহাস দেখুন | See the full history |  |
| `home.inbox` | নতুন বিজ্ঞপ্তি: {n} | New notifications: {n} |  |

## doc

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `doc.prescription` | প্রেসক্রিপশন | Prescription |  |
| `doc.lab_report` | ল্যাব রিপোর্ট | Lab report |  |
| `doc.discharge_summary` | হাসপাতালের ছাড়পত্র | Discharge summary |  |
| `doc.other` | অন্যান্য নথি | Other document |  |

## status

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `status.uploaded` | আপলোড হয়েছে | Uploaded |  |
| `status.extracting` | পড়া হচ্ছে | Being read |  |
| `status.needs_review` | যাচাই বাকি | Needs checking |  |
| `status.extraction_failed` | পড়া যায়নি | Couldn't be read |  |
| `status.verified` | যাচাই হয়েছে | Verified |  |
| `status.rejected` | বাতিল | Rejected |  |

## tl

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `tl.title` | টাইমলাইন | Timeline |  |
| `tl.medication` | ওষুধ | Medicine |  |
| `tl.vital_reading` | ভাইটাল রিডিং | Vital reading |  |
| `tl.lab_result` | ল্যাব রিপোর্ট | Lab result |  |
| `tl.heading` | চিকিৎসার ইতিহাস | Medical history |  |
| `tl.today` | আজ | Today |  |
| `tl.more` | বাছাই | Filter |  |
| `tl.badgeWaiting` | যাচাই অপেক্ষমাণ | Waiting to be verified |  |
| `tl.newDoc` | নতুন {type} | New: {type} |  |
| `tl.docReading` | আপনার জমা দেওয়া নথিটি পড়া হচ্ছে… | The document you sent is being read… |  |
| `tl.docReview` | নথিটি পড়া হয়েছে। মিলিয়ে দেখে নিশ্চিত করুন। | The document has been read. Please check it and confirm. |  |
| `tl.docFailed` | নথিটি পড়া যায়নি। খুলে দেখুন। | The document couldn't be read. Please open it. |  |
| `tl.checkNow` | যাচাই করুন | Check it |  |
| `tl.openPrescription` | প্রেসক্রিপশন দেখুন | View prescription |  |
| `tl.openReport` | রিপোর্ট দেখুন | View report |  |
| `tl.openDischarge` | ছাড়পত্র দেখুন | View discharge summary |  |
| `tl.open` | বিস্তারিত দেখুন | View details |  |
| `tl.details` | নম্বর ও অন্যান্য তথ্য | IDs and other details |  |
| `tl.older` | আরও পুরোনো দেখুন | Show older |  |
| `tl.newer` | পরের মাস দেখুন | Show the next month |  |
| `tl.foldedNote` | আরও {n} মাসের রেকর্ড আছে। দেখতে ওপরের বোতামটি চাপুন। | There are records for {n} more month(s). Use the button above to show them. |  |
| `tl.filter` | দেখান | Show |  |
| `tl.all` | সব | All |  |
| `tl.reported` | নিজের দেওয়া | Self-reported |  |
| `tl.empty` | এখানে এখনো কিছু নেই। | Nothing here yet. |  |
| `tl.corrected` | সংশোধিত (সংস্করণ {n}) | Corrected (version {n}) |  |
| `tl.history` | সংশোধনের ইতিহাস | Correction history |  |
| `tl.prescription` | প্রেসক্রিপশন | Prescription |  |
| `tl.visit` | ডাক্তার দেখানো | Visit |  |
| `tl.diagnosis` | রোগনির্ণয় | Diagnosis |  |
| `tl.allergy` | অ্যালার্জি | Allergy |  |
| `tl.follow_up` | ফলো-আপ | Follow-up |  |
| `tl.admission` | হাসপাতালে ভর্তি | Admission |  |
| `tl.discharge` | হাসপাতাল থেকে ছাড়া | Discharge |  |
| `tl.vaccination` | টিকা | Vaccination |  |
| `tl.symptom` | উপসর্গ | Symptom |  |
| `tl.own_history` | নিজের স্বাস্থ্যের তথ্য | What I know about my health |  |
| `tl.search` | টাইমলাইনে খুঁজুন | Search the timeline |  |
| `tl.searchHint` | ওষুধ, রিপোর্ট, হাসপাতাল বা তারিখ খুঁজুন… | Medicine, report, hospital or date… |  |
| `tl.from` | এই তারিখ থেকে | From |  |
| `tl.to` | এই তারিখ পর্যন্ত | Up to |  |
| `tl.rangeHint` | দিন/মাস/বছর, মাস/বছর বা শুধু বছর লিখুন। যেমন ০৮/২০২৬ | Type day/month/year, month/year or only the year, such as 08/2026 |  |
| `tl.dateBad` | তারিখটি বোঝা যায়নি, তাই এটি ধরে বাছা হয়নি। | This date could not be read, so it is not used. |  |
| `tl.sort` | সাজান | Sort |  |
| `tl.newest` | সর্বশেষ আগে | Newest first |  |
| `tl.oldest` | পুরোনো আগে | Oldest first |  |
| `tl.type` | ধরন অনুযায়ী দেখান | Show by type |  |
| `tl.noMatch` | এই বাছাইয়ে কিছু মেলেনি। | Nothing matches this filter. |  |
| `tl.clearFilters` | সব দেখান | Show everything |  |
| `tl.sourceUnavailable` | মূল নথি পাওয়া যাচ্ছে না | Source document not available |  |
| `tl.eventId` | ইভেন্ট | Event |  |
| `tl.docId` | নথি | Document |  |

## prov

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `prov.staff` | যাচাইকারী মিলিয়েছেন | Checked by a verifier |  |
| `prov.patient` | রোগী নিজে মিলিয়েছেন | Checked by the patient |  |
| `prov.patient_reported` | রোগীর নিজের দেওয়া · যাচাই হয়নি | Patient-reported · not verified |  |
| `prov.chw_measured` | স্বাস্থ্যকর্মী মেপেছেন · যাচাই হয়নি | Measured by a health worker · not verified |  |

## reviewer

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `reviewer.pending` | এই লেখা এখনো ক্লিনিক্যাল রিভিউয়ারের অনুমোদনের অপেক্ষায়। | This text is still waiting for the clinical reviewer's approval. |  |

## notFound

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `notFound.title` | পাতাটি পাওয়া যায়নি | Page not found |  |
| `notFound.body` | ঠিকানাটি ভুল হতে পারে, অথবা পাতাটি আর নেই। | The address may be wrong, or the page is no longer here. |  |

## crash

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `crash.title` | পাতাটি খোলা গেল না | This page could not be opened |  |
| `crash.body` | আমাদের দিকে একটি সমস্যা হয়েছে। পাতাটি আবার খুলে দেখুন। | Something went wrong on our side. Try opening the page again. |  |
| `crash.reload` | পাতাটি আবার খুলুন | Reload the page |  |

## problem

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `problem.home` | প্রথম পাতায় যান | Go to the first page |  |

## portal

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `portal.choose` | পোর্টাল বেছে নিন | Choose a portal |  |
| `portal.devNote` | ডেভেলপমেন্ট পাতা: সব পোর্টালের লগইন এক জায়গায়। | Development page: every portal's sign-in in one place. |  |
| `portal.patient` | রোগী | Patient |  |
| `portal.patient.desc` | নথি, টাইমলাইন, সম্মতি, ভাইটালস | Documents, timeline, consent, vitals |  |
| `portal.doctor` | ডাক্তার | Doctor |  |
| `portal.doctor.desc` | সম্মতি নিয়ে সারাংশ ও নিরাপত্তা সতর্কতা | Summary and safety alerts under consent |  |
| `portal.verifier` | যাচাইকারী / স্বাস্থ্যকর্মী | Verifier / CHW |  |
| `portal.verifier.desc` | রোগীর উপস্থিতিতে নথি তোলা ও যাচাই | Capture and verify with the patient present |  |
| `portal.console` | রিভিউয়ার ও অ্যাডমিন | Reviewer and admin |  |
| `portal.console.desc` | অনুমোদন, নিয়ম, অডিট | Approvals, rules, audit |  |

## login

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `login.agree` | আমি গোপনীয়তা নীতি ও ব্যবহারের শর্ত পড়েছি এবং মেনে নিচ্ছি। | I have read and accept the privacy policy and the terms of use. |  |
| `login.fixPhone` | ১১ অঙ্কের মোবাইল নম্বর লিখুন, যেমন ০১৭০০০০০০০১। | Enter an 11-digit mobile number, for example 01700000001. |  |
| `login.title` | লগইন | Sign in |  |
| `login.intro` | মোবাইল নম্বর ও পাসওয়ার্ড দিন। | Enter your mobile number and password. |  |
| `login.password` | পাসওয়ার্ড | Password |  |
| `login.newPassword` | নতুন পাসওয়ার্ড | New password |  |
| `login.reset` | নতুন পাসওয়ার্ড দিন | Set a new password |  |
| `login.passwordHint` | কমপক্ষে ৮ অক্ষর। সহজে অনুমান করা যায় এমন কিছু দেবেন না। | At least 8 characters, and not easy to guess. |  |
| `login.passwordKeep` | পাসওয়ার্ডটি লিখে নিরাপদ জায়গায় রাখুন। ভুলে গেলে এই অ্যাকাউন্টে আর ঢোকা যাবে না। | Write the password down and keep it safe. If you forget it, you can't get back into this account. |  |
| `login.showPassword` | পাসওয়ার্ড দেখান | Show password |  |
| `login.forgot` | পাসওয়ার্ড ভুলে গেছেন? | Forgot your password? |  |
| `login.forgotStaff` | অ্যাডমিনকে বলুন। তিনি নতুন পাসওয়ার্ড বসিয়ে আপনাকে জানাবেন। ঢোকার পর “আমার অ্যাকাউন্ট” পাতায় সেটি বদলে নিন। | Ask an admin. They set a new password and tell it to you. Once you're in, change it on the “My account” page. |  |
| `login.forgotPatient` | ভুলে যাওয়া পাসওয়ার্ড ফেরানোর উপায় নেই। আগে ব্যবহার করা কোনো ফোন বা ব্রাউজারে লগইন থাকতে পারে, সেখানে দেখুন। না থাকলে অন্য একটি মোবাইল নম্বর দিয়ে নতুন অ্যাকাউন্ট খুলুন; আগের রেকর্ড সেখানে আসবে না। | A forgotten password can't be recovered. Check any phone or browser you used before: you may still be signed in there. If not, open a new account with a different mobile number; your earlier record won't be in it. |  |
| `login.mock` | ডেমো মোড: সব তথ্য কাল্পনিক। | Demo mode: all data is synthetic. |  |
| `login.expired` | আপনার সেশন শেষ হয়ে গেছে। আবার লগইন করুন। | Your session has ended. Please sign in again. |  |
| `login.phone` | মোবাইল নম্বর | Mobile number |  |
| `login.phoneHint` | যেমন ০১৭০০০০০০০১ | For example 01700000001 |  |
| `login.verify` | লগইন করুন | Sign in |  |
| `login.name` | পুরো নাম | Full name |  |
| `login.dob` | জন্ম তারিখ | Date of birth |  |
| `login.dobDay` | দিন | Day |  |
| `login.dobMonth` | মাস | Month |  |
| `login.dobYear` | বছর | Year |  |
| `login.dobHint` | যেমন দিন ১৭, মাস ০৮, বছর ১৯৬৫ | For example day 17, month 08, year 1965 |  |
| `login.sex` | লিঙ্গ | Sex |  |
| `login.sex.F` | নারী | Female |  |
| `login.sex.M` | পুরুষ | Male |  |
| `login.sex.O` | অন্যান্য | Other |  |
| `login.signup.patient` | রোগী অ্যাকাউন্ট খুলুন | Create patient account |  |
| `login.signup.doctor` | ডাক্তার হিসেবে আবেদন করুন | Apply for doctor access |  |
| `login.signup.verifier` | যাচাইকারী হিসেবে আবেদন করুন | Apply as a verifier |  |
| `login.signupIntro.patient` | আপনার তথ্য, মোবাইল নম্বর ও একটি পাসওয়ার্ড দিন। কোনো কোড লাগবে না। | Enter your details, mobile number and a password. No code is needed. |  |
| `login.signupIntro.doctor` | নাম, মোবাইল নম্বর ও একটি পাসওয়ার্ড দিন। তারপর ফোনের একটি অ্যাপ দিয়ে দুই ধাপের লগইন চালু করে BMDC নম্বর জমা দেবেন। অ্যাডমিন অনুমোদন করলে রোগীর অনুমতি চাইতে পারবেন। | Enter your name, mobile number and a password. You then turn on two-step sign-in with an app on your phone, and submit your BMDC number. Once an admin approves it, you can ask patients for consent. |  |
| `login.signupIntro.verifier` | নাম, মোবাইল নম্বর ও একটি পাসওয়ার্ড দিন। তারপর ফোনের একটি অ্যাপ দিয়ে দুই ধাপের লগইন চালু করবেন। অ্যাডমিন অনুমোদন করলে কাজ শুরু করতে পারবেন। | Enter your name, mobile number and a password. You then turn on two-step sign-in with an app on your phone. You can start once an admin approves you. |  |
| `login.create` | অ্যাকাউন্ট খুলুন | Create account |  |
| `login.sex.choose` | বেছে নিন | Choose |  |
| `login.haveAccount` | অ্যাকাউন্ট আছে? | Already have an account? |  |
| `login.noAccount` | নতুন এসেছেন? | New here? |  |
| `login.otherPortal` | আপনি “{as}” হিসেবে লগইন করা আছেন। এই পাতাটি “{page}” অ্যাকাউন্টের জন্য। | You are signed in as “{as}”. This page is for “{page}” accounts. |  |
| `login.signedIn` | আপনি এই ব্রাউজারে আগে থেকেই লগইন করা আছেন। অন্য কারও অ্যাকাউন্ট খুলতে চাইলে আগে লগআউট করুন। | You are already signed in on this browser. To open an account for someone else, sign out first. |  |
| `login.goOwn` | আমার পাতায় যান | Go to my pages |  |
| `login.otherNumber` | লগআউট করে অন্য নম্বর দিন | Sign out and use another number |  |
| `login.portals` | অন্য লগইন: | Other sign-ins: |  |

## err

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `err.policy_not_accepted` | অ্যাকাউন্ট খুলতে গোপনীয়তা নীতি ও ব্যবহারের শর্ত মেনে নিতে হবে। | To open an account you need to accept the privacy policy and the terms of use. |  |
| `err.invalid_code` | কোডটি ভুল বা মেয়াদ শেষ। | That code is wrong or has expired. |  |
| `err.invalid_phone` | সঠিক মোবাইল নম্বর লিখুন। | Enter a valid mobile number. |  |
| `err.too_many_requests` | অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন। | Too many tries. Wait a little and try again. |  |
| `err.network_unavailable` | সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখুন। | The server can't be reached. Check your internet connection. |  |
| `err.timeout` | সার্ভার সময়মতো উত্তর দেয়নি। একটু পরে আবার চেষ্টা করুন। | The server did not answer in time. Try again in a little while. |  |
| `err.medicine_source_unavailable` | ওষুধের তথ্যের উৎস এখন উত্তর দিচ্ছে না। একটু পরে আবার চেষ্টা করুন। | The medicine source is not answering now. Try again in a little while. |  |
| `err.not_built` | এই অংশটি এখনো সার্ভারে চালু হয়নি। তাই এখানে কোনো তথ্য দেখানো হচ্ছে না। | This part isn't on the server yet, so nothing is shown here. |  |
| `err.not_revocable` | এই সম্মতি এখন সক্রিয় নয়। | This consent isn't active now. |  |
| `err.not_pending` | এই অনুরোধ আর খোলা নেই। | This request is no longer open. |  |
| `err.not_allowed_state` | নথিটি এখন এই অবস্থায় নেই। | The document isn't in that state now. |  |
| `err.retry_limit_reached` | এই নথি পড়ার সব চেষ্টা শেষ। হাতে লিখে দিন। | Every reading attempt for this document is used. Enter it by hand. |  |
| `err.not_retryable` | এই নথি আবার চেষ্টা করেও পড়া যাবে না। হাতে লিখে দিন। | Trying again won't read this document. Enter it by hand. |  |
| `err.extraction_in_progress` | নথিটি এখন পড়া হচ্ছে। একটু পরে আবার চেষ্টা করুন। | The document is being read right now. Try again shortly. |  |
| `err.invalid_document` | এক থেকে দশটি ছবি দিন। | Add one to ten images. |  |
| `err.image_file_too_large` | এই ছবির ফাইল খুব বড়। | This image file is too large. |  |
| `err.image_unsupported` | শুধু JPEG বা PNG ছবি দেওয়া যাবে। | Only JPEG or PNG images are accepted. |  |
| `err.image_undecodable` | এই ফাইলটি পড়া যাচ্ছে না, হয়তো নষ্ট। | This file can't be read; it may be damaged. |  |
| `err.image_too_large` | এই ছবিতে অনেক বেশি পিক্সেল। | This image has too many pixels. |  |
| `err.pdf_unreadable` | এই PDF খোলা যাচ্ছে না (ফাইলটি নষ্ট বা পাসওয়ার্ড দিয়ে বন্ধ থাকতে পারে)। | This PDF cannot be opened (it may be damaged or password-protected). |  |
| `err.too_many_codes` | অনেকবার ভুল কোড দেওয়া হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন। | Too many wrong codes. Try again in 15 minutes. |  |
| `err.second_factor_required` | আগে ফোনের অ্যাপের কোড দিন। | Enter the code from your phone's app first. |  |
| `err.second_factor_on` | দুই ধাপের লগইন আগে থেকেই চালু আছে। | Two-step sign-in is already on. |  |
| `err.second_factor_off` | আগে দুই ধাপের লগইন চালু করুন। | Turn on two-step sign-in first. |  |
| `err.own_second_factor` | নিজেরটি নিজে মুছতে পারবেন না। আরেকজন অ্যাডমিনকে বলুন। | You can't clear your own. Ask another admin. |  |
| `err.too_many_attempts` | অনেকবার ভুল কোড দেওয়া হয়েছে, তাই এই কোড আর কাজ করবে না। “আবার কোড পাঠান” চাপুন। | Too many wrong codes, so this code no longer works. Press “Send the code again”. |  |
| `err.name_required` | আপনার নাম লিখুন। | Enter your name. |  |
| `err.sex_required` | লিঙ্গ বেছে নিন। | Choose one. |  |
| `err.password_required` | পাসওয়ার্ড লিখুন। | Enter your password. |  |
| `err.invalid_password` | নম্বর বা পাসওয়ার্ড ঠিক নয়। আবার দিন। | The number or the password isn't right. Try again. |  |
| `err.weak_password` | এই পাসওয়ার্ড খুব ছোট বা সহজ। কমপক্ষে ৮ অক্ষরের অন্য একটি দিন, নিজের মোবাইল নম্বর নয়। | That password is too short or too easy. Choose another of at least 8 characters, not your mobile number. |  |
| `err.too_many_passwords` | অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন। | Too many wrong passwords. Try again in 15 minutes. |  |
| `err.phone_registered` | এই নম্বরে আগে থেকেই অ্যাকাউন্ট আছে। লগইন করুন, অথবা অন্য নম্বর দিন। | This number already has an account. Sign in, or use a different number. |  |
| `err.invalid_dob` | জন্ম তারিখ ঠিক নেই। ১৯০০ সাল থেকে আজকের মধ্যে একটি তারিখ দিন। | That date of birth isn't right. Enter a date from 1900 to today. |  |
| `err.slot_overlap` | এই সময়ের মধ্যে আপনার আগে থেকেই সময় খোলা আছে। | You already have times open in this period. |  |
| `err.slot_in_past` | এই সময় পেরিয়ে গেছে। | This time has already passed. |  |
| `err.slot_end` | শেষের সময় শুরুর পরে দিন, অন্তত একজন রোগীর সময় রেখে। | The end must come after the start, with room for at least one patient. |  |
| `err.slot_too_far` | সর্বোচ্চ ৯০ দিন পরের তারিখ দেওয়া যায়। | You can open times at most 90 days ahead. |  |
| `err.slot_taken` | এই সময়টি আরেকজন নিয়ে ফেলেছেন। অন্য সময় বেছে নিন। | Someone else has taken this time. Please pick another. |  |
| `err.slot_not_open` | এই সময়টি আর খালি নেই। অন্য সময় বেছে নিন। | This time is no longer open. Please pick another. |  |
| `err.already_booked` | এই ডাক্তারের কাছে আপনার একটি অনুরোধ বা অ্যাপয়েন্টমেন্ট আগে থেকেই আছে। | You already have a request or an appointment with this doctor. |  |
| `err.too_many_open` | একসাথে এর বেশি অনুরোধ রাখা যায় না। আগে একটি বাতিল করুন। | You have too many open requests. Cancel one first. |  |
| `err.appointment_closed` | এই অ্যাপয়েন্টমেন্ট আর বদলানো যাবে না। পাতাটি আবার খুলে দেখুন। | This appointment can no longer be changed. Please reload the page. |  |
| `err.ai_unavailable` | AI এখন উত্তর দিতে পারছে না। একটু পরে আবার চেষ্টা করুন। | The AI cannot answer now. Please try again a little later. |  |
| `err.ai_limit_reached` | আজ AI-কে আর প্রশ্ন করা যাবে না। কাল আবার করা যাবে। | You can't ask the AI more questions today. Please try again tomorrow. |  |
| `err.ai_chat_off` | AI বন্ধ আছে। | The AI is turned off. |  |
| `err.unclear_left` | ওষুধ, তারিখ বা ডাক্তারের লেখায় এখনো অস্পষ্ট জায়গা আছে। কাগজ দেখে আগে ঠিক করুন। | A medicine, the date or the doctor is still unclear. Check the paper and settle it first. |  |
| `err.invalid_text` | লেখাটি খুব বড়, বা ঠিকভাবে পাঠানো যায়নি। | The text is too long, or could not be sent. |  |
| `err.duplicate_document` | এই একই ছবি আগেই রেকর্ডে আছে। আবার নিশ্চিত করলে একই তথ্য দুবার যেত, তাই নেওয়া হয়নি। | These same photos are already in the record. Confirming again would save everything twice, so it was not done. |  |
| `err.not_active` | এই অনুমতি এখন আর চালু নেই। রোগীর কাছে আবার অনুমতি চান। | This permission is no longer active. Ask the patient again. |  |
| `err.password_not_set` | এই অ্যাকাউন্টে পাসওয়ার্ড নেই, তাই এখানে কিছু বদলানো যাবে না। | This account has no password, so nothing can be changed here. |  |
| `err.confirmation_required` | এই মানটি অস্বাভাবিক দেখাচ্ছে। নিশ্চিত করুন। | This value looks unusual. Confirm it. |  |
| `err.invalid_reading` | মান ও একক আবার দেখুন। | Check the value and the unit. |  |
| `err.reading_id_conflict` | এই রিডিংটি আগে অন্য মান দিয়ে সংরক্ষিত হয়েছে। পাতাটি আবার খুলুন। | This reading was already saved with different values. Reload the page. |  |
| `err.already_corrected` | এটি আগেই সংশোধন করা হয়েছে। সর্বশেষটি সংশোধন করুন। | This was already corrected. Correct the newest one. |  |
| `err.invalid_contact` | প্রত্যেকের নাম ও সঠিক ফোন নম্বর দিন। | Give each person a name and a valid phone number. |  |
| `err.user_not_verified` | আপনার নিবন্ধন যাচাই হয়নি। | Your registration isn't verified. |  |
| `err.patient_not_found` | এই Health ID-তে কোনো রোগী নেই। | No patient has this Health ID. |  |
| `err.consent_required` | এই রোগীর সক্রিয় সম্মতি নেই। | There's no active consent for this patient. |  |
| `err.category_not_allowed` | রোগী এই অংশের অনুমতি দেননি। | The patient hasn't allowed this section. |  |
| `err.reason_required` | কারণ লিখুন। | Write a reason. |  |
| `err.not_open` | এই সতর্কতা আগেই দেখা হয়েছে। | This alert was already handled. |  |
| `err.credential_exists` | এই নম্বর আগেই নিবন্ধিত। | This number is already registered. |  |
| `err.document_required` | ডাক্তার এখনো সনদের ছবি জমা দেননি, তাই অনুমোদন দেওয়া যাবে না। | The doctor has not uploaded the certificate image yet, so it cannot be approved. |  |
| `err.invalid_credential` | নিবন্ধন নম্বর লিখুন। | Enter the registration number. |  |
| `err.emergency_not_enabled` | আপনার জরুরি প্রবেশাধিকার নেই। | You don't have emergency access. |  |
| `err.role_not_allowed` | আপনার এটি করার অনুমতি নেই। | You're not allowed to do this. |  |
| `err.user_suspended` | এই অ্যাকাউন্ট স্থগিত। | This account is suspended. |  |
| `err.invalid_categories` | অন্তত একটি অংশ বেছে নিন। | Choose at least one section. |  |
| `err.not_found` | খুঁজে পাওয়া যায়নি, অথবা দেখার অনুমতি নেই। | Not found, or you're not allowed to see it. |  |
| `err.unauthenticated` | আবার লগইন করুন। | Sign in again. |  |
| `err.review_required` | কাগজটি আবার পড়া হয়েছে বা লেখাটি এখনো মেলানো হয়নি। পাতাটি আবার খুলে লেখাটি মিলিয়ে দেখুন। | The paper was read again, or its text has not been checked yet. Open the page again and check the text. |  |
| `err.date_required` | নথির তারিখ লিখুন। তারিখ ছাড়া নিশ্চিত করা যাবে না। | Enter the document's date. It can't be confirmed without one. |  |
| `err.invalid_date` | তারিখটি ঠিক নেই। দিন/মাস/বছর আকারে লিখুন। | That date isn't valid. Write it as day/month/year. |  |
| `err.unknown_field` | এই নথিতে এমন কোনো ঘর নেই। | This document has no such field. |  |
| `err.invalid_field` | একটি ঘরের লেখা ঠিক নেই। আবার দেখুন। | One field isn't valid. Check it again. |  |
| `err.invalid_fields` | তথ্যগুলো পড়া যায়নি। আবার চেষ্টা করুন। | The fields couldn't be read. Try again. |  |
| `err.not_configured` | এই সুবিধা এখনো চালু করা হয়নি। পরে আবার চেষ্টা করুন। | This isn't switched on yet. Try again later. |  |
| `err.invalid_request` | তথ্যগুলো আবার দেখুন। | Check the details and try again. |  |
| `err.invalid_rule` | ধরন, তীব্রতা, সংজ্ঞা আর দুই ভাষার ব্যাখ্যা আবার দেখুন। | Check the type, severity, definition and both explanations. |  |
| `err.invalid_rule_definition` | এই ধরনের নিয়মে নির্ধারিত সংজ্ঞা (schema), দরকারি key আর তীব্রতা দিন। | For this rule type, use its schema definition with the required keys, and set a severity. |  |
| `err.query_required` | খোঁজার জন্য অন্তত একটি শব্দ লিখুন। | Type at least one word to search for. |  |
| `err.query_too_long` | খোঁজার লেখা ছোট করুন: সর্বোচ্চ ২০০ অক্ষর। | Shorten the search: at most 200 characters. |  |
| `err.draft_exists` | এই নিয়মের একটি খসড়া আগে থেকেই পর্যালোচনার অপেক্ষায়। | This rule already has a draft waiting for review. |  |
| `err.not_draft` | শুধু খসড়ার পর্যালোচনা করা যায়। | Only a draft can be reviewed. |  |
| `err.invalid_decision` | ন্যায্য বা অন্যায্য বেছে নিন। | Choose justified or unjustified. |  |
| `err.invalid_file` | খালি নয় এমন একটি CSV ফাইল বেছে নিন। | Choose a CSV file that isn't empty. |  |
| `err.invalid_content` | দুই ভাষার লেখা, উৎসের নাম আর তারিখ সব দিন। উৎসের ঠিকানা দিলে তা https দিয়ে শুরু হতে হবে। | Give the text in both languages, and the source's name and date. An address must start with https. |  |
| `err.not_published` | শুধু অনুমোদিত লেখা তুলে নেওয়া যায়। | Only approved content can be withdrawn. |  |
| `err.too_many_dependents` | আর কাউকে যোগ করা যাবে না। সর্বোচ্চ সংখ্যা পূর্ণ হয়েছে। | You can't add anyone else. You have reached the limit. |  |
| `err.too_many_own` | নিজের লেখা আর রিমাইন্ডার যোগ করা যাবে না। আগে একটি পুরোপুরি বন্ধ করুন। | You can't add another reminder of your own. Stop one for good first. |  |
| `err.deletion_waiting` | আপনার অ্যাকাউন্ট মুছে ফেলার অপেক্ষায় আছে, তাই নতুন কাউকে যোগ করা যাবে না। | Your account is waiting to be deleted, so you can't add anyone. |  |
| `err.has_dependents` | আগে পরিবারের যাঁদের রেকর্ড রাখেন, তাঁদের রেকর্ড বুঝিয়ে দিন বা মুছে ফেলুন। | First hand over or delete the records of the family members you look after. |  |
| `err.not_guardian` | এই রেকর্ড আর আপনার কাছে নেই। নিজের রেকর্ডে ফিরুন। | You no longer keep this record. Go back to your own. |  |
| `err.own_account_only` | অন্যের রেকর্ড খোলা থাকলে এটি করা যায় না। | This can't be done while someone else's record is open. |  |
| `err.unknown_dose` | এই ডোজটি এখনকার অনুমোদিত সূচিতে নেই। পাতাটি আবার খুলুন। | This dose is not in the approved schedule now. Open the page again. |  |
| `err.source_required` | ফাইলটি কোথা থেকে এবং কোন শর্তে পাওয়া, তা লিখুন। | Say where the file came from and on what terms. |  |
| `err.invalid_catalog` | এই ফাইলটি তালিকা হিসেবে ব্যবহার করা যাচ্ছে না। কলাম ও ফাইলের ধরন দেখুন। | This file can't be used as a catalog. Check its columns and format. |  |
| `err.four_eyes` | নিজের লেখা খসড়া নিজে অনুমোদন করা যায় না। অন্য একজন রিভিউয়ারকে অনুমোদন করতে হবে। | You can't approve a draft you wrote. Another reviewer must approve it. |  |
| `err.invalid_vital_threshold` | ভাইটাল সীমার নিয়মে vital_type (bp বা glucose) ও তার সঙ্গে মেলে এমন unit দিন। | A vital threshold rule needs vital_type (bp, glucose, pulse or weight) and a unit that fits it. |  |
| `err.invalid_role` | যাচাইকারী বা ক্লিনিক্যাল রিভিউয়ার বেছে নিন। | Choose verifier or clinical reviewer. |  |
| `err.invalid_name` | নাম লিখুন। | Enter the name. |  |
| `err.phone_exists` | এই নম্বরে আগে থেকেই একটি অ্যাকাউন্ট আছে। | This number already has an account. |  |
| `err.version_conflict` | অন্য কেউ এই সীমা বদলেছেন। আবার লোড করে দেখুন। | Someone else changed these thresholds. Reload and check them. |  |
| `err.invalid_threshold` | সার্ভার এই মান গ্রহণ করেনি। ক্ষেত্র ও মান আবার দেখুন। | The server did not accept these values. Check the fields and values. |  |

## more

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `more.account` | অ্যাকাউন্ট | Account |  |
| `more.signOutAll` | সব ডিভাইস থেকে লগআউট | Sign out on all devices |  |
| `more.signOutAll.desc` | ফোন হারালে বা অন্যের ডিভাইসে লগইন থেকে গেলে এটি চাপুন। সব জায়গা থেকে লগআউট হবে, আবার পাসওয়ার্ড দিয়ে ঢুকতে হবে। | Use this if you lost your phone or stayed signed in on someone else's device. You'll be signed out everywhere and need your password to sign in again. |  |
| `more.export` | আমার তথ্য ডাউনলোড | Download my data |  |
| `more.export.desc` | আপনার টাইমলাইন, রিমাইন্ডার, অ্যাপয়েন্টমেন্ট, সম্মতি, কে কখন তথ্য দেখেছেন এবং নিজে লেখা ভাইটালস (আলাদা অংশে) একটি JSON ফাইলে। নথির ছবি এতে নেই, নিচের ZIP ফাইলে আছে। ফাইলটি নিরাপদে রাখুন। | Your timeline, reminders, appointments, consents, who viewed your record and when, and the vitals you entered yourself (in a separate part), as one JSON file. Document photos are not in it; they are in the ZIP file below. Keep the file safe. |  |
| `more.export.done` | ফাইল ডাউনলোড হয়েছে। | File downloaded. |  |
| `more.zip` | ছবিসহ সব ডাউনলোড (ZIP) | Download everything with photos (ZIP) |  |
| `more.zip.desc` | ওপরের দুটি ফাইল আর আপনার তোলা সব নথির আসল ছবি একসঙ্গে। এতে সব কাগজ থাকে, তাই আবার পাসওয়ার্ড লাগে। ফাইলটি অন্যের ফোনে বা কম্পিউটারে রাখবেন না। | Both files above and the original photos of all your documents together. It holds every paper, so it asks for your password again. Do not leave the file on somebody else's phone or computer. |  |
| `more.zip.go` | ডাউনলোড করুন | Download |  |
| `more.zip.busy` | ফাইল তৈরি হচ্ছে… | Making the file… |  |
| `more.fhir` | FHIR ফাইল ডাউনলোড | Download a FHIR file |  |
| `more.fhir.desc` | একই রেকর্ড FHIR নামের আন্তর্জাতিক ধরনে, যা অন্য হাসপাতালের software পড়তে পারে। এতে ওষুধ, পরীক্ষার ফল, এলার্জি, রোগনির্ণয়, মাপ, টিকা, উপসর্গ ও আপনার নিজের বলা তথ্য থাকে। প্রেসক্রিপশন, ভর্তি ও ফলো-আপের তারিখ নেই। | The same record as FHIR R4, an international form other hospitals' software can read. It has medicines, test results, allergies, diagnoses, readings, vaccinations, symptoms and what you told us yourself. Prescriptions, hospital stays and follow-up dates are not in it. |  |
| `more.title` | আরও | More |  |
| `more.vitals` | হোম ভাইটালস | Home vitals |  |
| `more.vitals.desc` | নিজে মাপা রক্তচাপ, শর্করা, নাড়ির গতি ও ওজন লিখুন | Log your own blood pressure, glucose, heart rate and weight |  |
| `more.reminders` | রিমাইন্ডার | Reminders |  |
| `more.reminders.desc` | ওষুধ, ফলো-আপ বা নিজের লেখা কাজ মনে করানো | Medicines, follow-ups, or anything you write yourself |  |
| `more.help` | অসুস্থ বোধ করছেন? | Feeling unwell? |  |
| `more.help.desc` | কোন বিভাগে যাবেন, সেই নির্দেশনা | Guidance on which department to see |  |
| `more.firstAid` | প্রাথমিক চিকিৎসা | First aid |  |
| `more.firstAid.desc` | প্রাথমিক চিকিৎসার কার্ড | First-aid cards |  |
| `more.emergency` | জরুরি কার্ড | Emergency card |  |
| `more.emergency.desc` | ৯৯৯ ও জরুরি বার্তা | 999 and the emergency message |  |
| `more.profile` | জরুরি প্রোফাইল | Emergency profile |  |
| `more.profile.desc` | জরুরি অবস্থায় কী দেখা যাবে, তা বেছে নিন | Choose what an emergency doctor can see |  |
| `more.care` | যাঁদের দেখাশোনা করি | People I care for |  |
| `more.care.desc` | অনুমতি নিয়ে অন্য রোগীর নথি ও টাইমলাইন | Another patient's documents and timeline, with their permission |  |
| `more.record` | আমার রেকর্ড | My record |  |
| `more.me` | আমি ও আমার পরিবার | Me and my family |  |
| `more.inbox.desc` | সম্মতির অনুরোধ, পরিচর্যাকারী ও নিরাপত্তা বিজ্ঞপ্তি | Consent requests, caregivers and security notices |  |

## sessions

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `sessions.title` | কোথায় লগইন আছে | Where you're signed in |  |
| `sessions.desc` | যেসব ডিভাইসে আপনার অ্যাকাউন্ট খোলা আছে। চেনেন না এমন কিছু দেখলে সেটি বন্ধ করুন। এই ডিভাইস বন্ধ করতে লগআউট চাপুন। | Devices where your account is open. End any you don't recognise. To end this device, use Sign out. |  |
| `sessions.this` | এই ডিভাইস | This device |  |
| `sessions.unknown` | অজানা ডিভাইস | Unknown device |  |
| `sessions.lastActive` | শেষ ব্যবহার: {when} | Last active: {when} |  |
| `sessions.end` | এই সেশন বন্ধ করুন | End this session |  |
| `sessions.confirm` | এই ডিভাইস থেকে লগআউট করবেন? | Sign out that device? |  |
| `sessions.ended` | সেশন বন্ধ হয়েছে। ওই ডিভাইসে আবার পাসওয়ার্ড দিয়ে ঢুকতে হবে। | Session ended. That device needs the password to sign in again. |  |

## nav

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `nav.account` | আমার অ্যাকাউন্ট | My account |  |
| `nav.home` | হোম | Home |  |
| `nav.timeline` | টাইমলাইন | Timeline |  |
| `nav.capture` | নথি তুলুন | Capture |  |
| `nav.consent` | সম্মতি | Consent |  |
| `nav.more` | আরও | More |  |
| `nav.patients` | রোগী খুঁজুন | Find patient |  |
| `nav.alerts` | নিরাপত্তা সতর্কতা | Safety alerts |  |
| `nav.breakglass` | জরুরি প্রবেশ | Emergency access |  |
| `nav.credentials` | আমার নিবন্ধন | My registration |  |
| `nav.queue` | যাচাই সারি | Verification queue |  |
| `nav.approvals` | নিবন্ধন অনুমোদন | Credential approvals |  |
| `nav.rules` | নিয়ম রেজিস্ট্রি | Rule registry |  |
| `nav.reviews` | জরুরি প্রবেশ পর্যালোচনা | Break-glass reviews |  |
| `nav.audit` | অডিট লগ | Audit log |  |
| `nav.metrics` | ওয়ার্কার মেট্রিক | Worker metrics |  |
| `nav.appointments` | অ্যাপয়েন্টমেন্ট | Appointments |  |
| `nav.catalog` | ওষুধের তালিকা আমদানি | Drug catalog import |  |
| `nav.staff` | কর্মী অ্যাকাউন্ট | Staff accounts |  |
| `nav.inbox` | বিজ্ঞপ্তি | Notifications |  |

## cmd

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cmd.open` | পাতা খুঁজুন | Find a page |  |
| `cmd.title` | কোন পাতায় যাবেন? | Which page? |  |
| `cmd.placeholder` | পাতার নাম লিখুন | Type a page name |  |
| `cmd.results` | পাতা | Pages |  |
| `cmd.none` | এই নামে কোনো পাতা নেই। | No page has that name. |  |
| `cmd.move` | সরান | move |  |
| `cmd.go` | খুলুন | open |  |
| `cmd.close` | বন্ধ | close |  |

## logout

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `logout.confirm` | এখন লগআউট করবেন? | Sign out now? |  |
| `logout.yes` | হ্যাঁ, লগআউট করুন | Yes, sign out |  |
| `logout.assist` | রোগীর সাথে চলমান সহায়তা সেশন এই স্ক্রিনে শেষ হয়ে যাবে। | The assisted session with the patient will end on this screen. |  |
| `logout.unsaved` | এই ফর্মে যা লিখেছেন তা সংরক্ষিত হয়নি, মুছে যাবে। | What you typed on this form is not saved and will be lost. |  |

## hs

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `hs.title` | আমার স্বাস্থ্য সারাংশ | My health summary |  |
| `hs.desc` | ওষুধ, রোগনির্ণয়, ল্যাব, বাসার রিডিং ও ফলো-আপ এক নজরে | Medicines, diagnoses, labs, home readings and follow-ups at a glance |  |
| `hs.intro` | শুধু আপনার রেকর্ডে যা লেখা আছে। এটি রোগনির্ণয় বা চিকিৎসা পরামর্শ নয়। | Only what is written in your record. This is not a diagnosis or medical advice. |  |
| `hs.meds` | নথিতে লেখা ওষুধ | Medicines written in documents |  |
| `hs.dx` | রোগনির্ণয় | Diagnoses |  |
| `hs.labs` | সাম্প্রতিক ল্যাবের ফল | Recent lab results |  |
| `hs.vitals` | বাসায় মাপা সাম্প্রতিক রিডিং | Recent home readings |  |
| `hs.symptoms` | উপসর্গের ডায়েরি থেকে সাম্প্রতিক লেখা | Recent entries from the symptom diary |  |
| `hs.follow` | সামনের ফলো-আপ | Upcoming follow-ups |  |
| `hs.none` | কোনো তথ্য রেকর্ড করা নেই | Not recorded yet |  |
| `hs.allergy` | এলার্জি | Allergies |  |
| `hs.noAllergy` | কোনো এলার্জি রেকর্ড করা নেই। এর মানে এলার্জি নেই, তা নয়। | No allergy is recorded. That doesn't mean there is none. |  |
| `hs.print` | ডাক্তারের জন্য ছাপান বা PDF করুন | Print or save as PDF for a doctor |  |
| `hs.printWhy` | ডাক্তার দেখানোর সময় এই পাতাটি কাগজে নিয়ে যেতে পারেন। এতে আপনার নাম ও স্বাস্থ্যের তথ্য থাকে, তাই যত্নে রাখুন। | You can take this page on paper to a doctor's visit. It has your name and health information, so keep it safe. |  |
| `hs.healthId` | হেলথ আইডি | Health ID |  |
| `hs.dob` | জন্মতারিখ | Date of birth |  |
| `hs.printed` | ছাপার তারিখ | Printed on |  |

## vac

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `vac.title` | টিকার রেকর্ড | Vaccination record |  |
| `vac.desc` | কোন টিকা কবে নিয়েছেন, লিখে রাখুন | Keep a note of which vaccines you had and when |  |
| `vac.intro` | আপনি যে টিকাগুলো নিয়েছেন সেগুলো টিকা কার্ড দেখে এখানে লিখুন। এগুলো আপনার নিজের দেওয়া তথ্য হিসেবে দেখাবে। | Write down the vaccines you had, from your vaccination card. They always show as reported by you. |  |
| `vac.add` | টিকা যোগ করুন | Add a vaccination |  |
| `vac.correct` | টিকার তথ্য সংশোধন করুন | Correct a vaccination |  |
| `vac.correcting` | আগের লেখাটি সংশোধন করছেন। আগেরটি ইতিহাসে থেকে যাবে। | You're correcting an earlier entry. The earlier one stays in the history. |  |
| `vac.correctOne` | সংশোধন করুন: {name} | Correct: {name} |  |
| `vac.name` | টিকার নাম | Vaccine name |  |
| `vac.nameHint` | কার্ডে যেভাবে লেখা আছে | As written on the card |  |
| `vac.nameMissing` | টিকার নাম লিখুন। | Write the vaccine's name. |  |
| `vac.date` | কবে নিয়েছেন | When you had it |  |
| `vac.dateHint` | দিন/মাস/বছর। দিন মনে না থাকলে শুধু মাস/বছর, বা শুধু বছর। | day/month/year. If you don't remember the day, only month/year, or only the year. |  |
| `vac.dateBad` | সঠিক তারিখ লিখুন, যেমন ১৭/০৮/২০২১, ০৮/২০২১ বা ২০২১। আজকের পরের তারিখ হবে না। | Enter a valid date, such as 17/08/2021, 08/2021 or 2021. It can't be after today. |  |
| `vac.dose` | কোন ডোজ (থাকলে) | Which dose (if known) |  |
| `vac.doseHint` | যেমন প্রথম ডোজ বা বুস্টার | For example first dose or booster |  |
| `vac.place` | কোথায় নিয়েছেন (থাকলে) | Where you had it (if known) |  |
| `vac.saved` | টিকার তথ্য রাখা হয়েছে। | Vaccination saved. |  |
| `vac.list` | আপনার লেখা টিকা | Vaccinations you wrote down |  |
| `vac.none` | কোনো টিকা লেখা নেই। এর মানে টিকা নেওয়া হয়নি, তা নয়। | No vaccination is written down. That doesn't mean you had none. |  |
| `vac.noSchedule` | পরের টিকা কবে নেবেন, তা এখানে বলা হয় না; স্বাস্থ্যকর্মী বা ডাক্তারকে জিজ্ঞেস করুন। | This page doesn't say when the next one is due; ask a health worker or doctor. |  |

## sym

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `sym.title` | উপসর্গের ডায়েরি | Symptom diary |  |
| `sym.desc` | কবে কেমন লাগছে, লিখে রাখুন | Keep a note of how you feel, day by day |  |
| `sym.intro` | কবে কেমন লেগেছে নিজের কথায় লিখুন। পরে ডাক্তারকে ঠিকঠাক বলতে সুবিধা হবে। এগুলো আপনার নিজের কথা হিসেবে দেখাবে, এখানে রোগ বলা হয় না। | Write in your own words how you felt and when. It helps you tell a doctor later. Entries always show as reported by you, and nothing here names an illness. |  |
| `sym.notWatched` | এই ডায়েরি কেউ সাথে সাথে পড়ে না। খুব খারাপ লাগলে অপেক্ষা করবেন না। | Nobody reads this diary as you write it. If you feel very unwell, don't wait. |  |
| `sym.add` | ডায়েরিতে লিখুন | Write in the diary |  |
| `sym.correct` | ডায়েরির লেখা সংশোধন করুন | Correct a diary entry |  |
| `sym.what` | কী সমস্যা হচ্ছে | What is wrong |  |
| `sym.whatHint` | যেমন মাথা ব্যথা, কখন হয়, কী করলে বাড়ে বা কমে | For example a headache, when it comes, what makes it better or worse |  |
| `sym.whatMissing` | কী সমস্যা হচ্ছে লিখুন। | Write what is wrong. |  |
| `sym.severity` | কতটা কষ্ট হচ্ছে (০ থেকে ১০) | How bad it is (0 to 10) |  |
| `sym.severityHint` | ০ মানে কষ্ট নেই, ১০ মানে সবচেয়ে বেশি। আপনার নিজের আন্দাজ। | 0 means no trouble, 10 means the worst. Your own judgement. |  |
| `sym.severityNone` | লিখব না | Leave out |  |
| `sym.date` | কবে | When |  |
| `sym.saved` | ডায়েরিতে লেখা হয়েছে। | Written in the diary. |  |
| `sym.list` | আগের লেখা | Earlier entries |  |
| `sym.none` | ডায়েরিতে এখনো কিছু লেখা নেই। | Nothing is written in the diary yet. |  |

## told

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `told.title.patient` | আপনার বলা এলার্জি আর কাগজের ওষুধ | Allergies you told us and the medicines on your papers |  |
| `told.title.doctor` | রোগীর নিজের বলা এলার্জি | Allergies the patient told of |  |
| `told.what` | যাচাই করা নথির ওষুধের সাথে মিলিয়ে দেখা হয়েছে। এলার্জির কথাটি রোগীর নিজের, যাচাই করা নয়। | Compared with the medicines on verified documents. The allergy itself is the patient's own word and is not verified. |  |
| `told.none` | রোগী নিজে কোনো এলার্জির কথা লেখেননি। এর মানে এলার্জি নেই, তা নয়। | The patient has written down no allergy. That doesn't mean there is none. |  |
| `told.unnamed` | একটি এলার্জি (নাম দেখার অনুমতি নেই) | An allergy (you may not see its name) |  |
| `told.match.patient` | আপনার কাগজের এই ওষুধে মিল আছে: {list}। ওষুধটি খাওয়ার আগে ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞেস করুন। | It fits this medicine on your papers: {list}. Ask a doctor or pharmacist before you take it. |  |
| `told.match.doctor` | যাচাই করা নথির এই ওষুধে একই উপাদান আছে: {list} | These medicines on verified documents have the same ingredient: {list} |  |
| `told.no_match` | যে ওষুধগুলো চেনা গেছে, তার সাথে মিল নেই। এর মানে নিরাপদ, তা নয়। | It fits none of the medicines we could recognise. That doesn't mean they are safe. |  |
| `told.not_checked` | নিজে থেকে মিলিয়ে দেখা যায়নি। | This could not be checked automatically. |  |
| `told.tellDoctor` | নতুন ওষুধ নেওয়ার আগে ডাক্তারকে নিজে বলুন। | Tell the doctor yourself before you take a new medicine. |  |
| `told.partly` | লেখার কিছু শব্দ চেনা যায়নি, সেগুলো মিলিয়ে দেখা হয়নি। | Some of the words are not known names, so they were not checked. |  |
| `told.unchecked` | এই ওষুধগুলোর উপাদান চেনা যায়নি, তাই মেলানো হয়নি: {list} | We don't know the ingredients of these medicines, so they were not compared: {list} |  |
| `told.checking` | নতুন তথ্য মিলিয়ে দেখা হচ্ছে। একটু পরে আবার দেখুন। | New information is being checked. Look again in a moment. |  |
| `told.noCatalog` | ওষুধের তালিকা এখন পাওয়া যাচ্ছে না, তাই কিছুই মিলিয়ে দেখা হয়নি। | The medicine list is not available now, so nothing was checked. |  |
| `told.checkedAt` | শেষ দেখা হয়েছে: {when} | Last checked: {when} |  |

## own

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `own.title` | নিজের স্বাস্থ্যের তথ্য | What I know about my health |  |
| `own.desc` | এলার্জি, পুরোনো রোগ, অপারেশন: কাগজ না থাকলেও লিখুন | Allergies, long-term illness, operations: even with no paper |  |
| `own.intro` | যা আপনি জানেন কিন্তু কাগজ নেই, এখানে লিখে রাখুন। ডাক্তার দেখবেন যে এটি আপনার নিজের কথা, যাচাই করা নয়। | Write down what you know but have no paper for. The doctor sees that it is your own word and not verified. |  |
| `own.notChecked` | এখানে লেখা এলার্জি আপনার কাগজের ওষুধের সাথে মিলিয়ে দেখা হয়। তবে এটি যাচাই করা তথ্য নয়, আর সব নাম চেনা যায় না। নতুন ওষুধ নেওয়ার আগে ডাক্তারকে নিজে বলুন। | An allergy written here is compared with the medicines on your papers. It is not a verified fact, and not every name can be recognised. Tell the doctor yourself before you take a new medicine. |  |
| `own.add` | তথ্য যোগ করুন | Add something |  |
| `own.correct` | তথ্য সংশোধন করুন | Correct an entry |  |
| `own.kind` | কী ধরনের তথ্য | What kind of information |  |
| `own.kindMissing` | কী ধরনের তথ্য, বেছে নিন। | Choose what kind of information it is. |  |
| `own.k.allergy` | এলার্জি | Allergy |  |
| `own.k.condition` | দীর্ঘদিনের রোগ | Long-term illness |  |
| `own.k.operation` | অপারেশন | Operation |  |
| `own.k.medicine` | কাগজ ছাড়া খাওয়া ওষুধ | Medicine taken without a paper |  |
| `own.k.family` | পরিবারে কারও রোগ | Illness in the family |  |
| `own.what` | কী, লিখুন | What it is |  |
| `own.whatHint` | যতটুকু জানেন ততটুকুই লিখুন। না জানলে আন্দাজ করবেন না। | Write only as much as you know. Don't guess. |  |
| `own.whatMissing` | তথ্যটি লিখুন। | Write what it is. |  |
| `own.sinceHint` | যেমন ছোটবেলা থেকে, ২০১৫ সাল। মনে না থাকলে খালি রাখুন। | For example since childhood, or 2015. Leave it empty if you don't remember. |  |
| `own.told` | {date} তারিখে জানিয়েছেন | Told on {date} |  |
| `own.dateIsTold` | এটি জানানোর তারিখ | This is the day it was told |  |
| `own.toldAllergy` | আপনি নিজে জানিয়েছেন (যাচাই হয়নি) | Told by you (not verified) |  |
| `own.saved` | তথ্য রাখা হয়েছে। | Saved. |  |
| `own.list` | আপনার লেখা তথ্য | What you wrote down |  |
| `own.none` | এখনো কিছু লেখা নেই। এর মানে কোনো রোগ বা এলার্জি নেই, তা নয়। | Nothing is written down yet. That doesn't mean you have no illness or allergy. |  |

## ml

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `ml.title` | ওষুধ খাওয়ার হিসাব | Medicine record |  |
| `ml.desc` | গত ৩০ দিনে কবে খেয়েছেন, কবে বাদ পড়েছে | When you took it and when you skipped it, over the last 30 days |  |
| `ml.intro` | গত ৩০ দিনে রিমাইন্ডারে আপনি যা চেপেছেন, তার হিসাব। | What you tapped on your reminders over the last 30 days. |  |
| `ml.none` | গত ৩০ দিনে কিছু লেখা নেই। রিমাইন্ডারে "খেয়েছি" বা "বাদ পড়েছে" চাপলে এখানে জমা হবে। | Nothing was noted in the last 30 days. When you tap Taken or Skipped on a reminder, it is counted here. |  |
| `ml.times` | {n} বার | {n} times |  |
| `ml.days` | {n} দিন | {n} days |  |
| `ml.blank` | কিছু লেখা হয়নি | Nothing noted |  |
| `ml.legend` | ✓ খেয়েছেন, ✕ বাদ পড়েছে। খালি ঘর মানে সেদিন কিছু লেখা হয়নি; খেয়েছেন কি না, জানা নেই। | ✓ taken, ✕ skipped. An empty box means nothing was noted that day; whether you took it is not known. |  |
| `ml.skippedOn` | বাদ পড়েছে: {dates} | Skipped on: {dates} |  |

## vn

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `vn.title` | ডাক্তারকে যা বলব | What I want to tell the doctor |  |
| `vn.desc` | সমস্যা আর প্রশ্ন আগে থেকে লিখে রাখুন | Write down your problems and questions beforehand |  |
| `vn.intro` | ডাক্তারের সামনে অনেক কথা মনে থাকে না। এখানে লিখে রাখুন। যে ডাক্তারকে আপনি টাইমলাইন দেখার অনুমতি দেবেন, তিনি এই লেখা দেখবেন। | It's easy to forget things in front of a doctor. Write them here. A doctor you allow to see your timeline will see this text. |  |
| `vn.label` | কী বলবেন বা জিজ্ঞেস করবেন | What to tell or ask |  |
| `vn.hint` | যেমন কী কষ্ট হচ্ছে, কবে থেকে, কী জানতে চান। জরুরি হলে লিখে অপেক্ষা করবেন না, ৯৯৯-এ ফোন করুন। | For example what is troubling you, since when, and what you want to know. In an emergency don't write and wait: call 999. |  |
| `vn.count` | {max} অক্ষরের মধ্যে {n}। | {n} of {max} characters. |  |
| `vn.written` | শেষ লেখা: {date} | Last written: {date} |  |
| `vn.saved` | লেখাটি রাখা হয়েছে। | Your text is saved. |  |
| `vn.cleared` | লেখাটি মুছে ফেলা হয়েছে। | Your text was removed. |  |
| `vn.edit` | লেখাটি বদলান | Change the text |  |

## tr

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `tr.title` | সময়ের সঙ্গে পরিবর্তন | Changes over time |  |
| `tr.desc` | রক্তচাপ, শর্করা ও ল্যাবের ফলের গ্রাফ | Graphs of blood pressure, glucose and lab results |  |
| `tr.intro` | রেকর্ডে যা লেখা আছে, গ্রাফে শুধু তা-ই। কোনো মান ভালো না খারাপ, তা এখানে বলা হয় না। | The graphs show only what is in the record. They don't say whether a value is good or bad. |  |
| `tr.home` | বাসায় বা স্বাস্থ্যকর্মীর মাপা রিডিং | Readings taken at home or by a health worker |  |
| `tr.labs` | নথি থেকে যাচাই করা ল্যাবের ফল | Lab results checked against documents |  |
| `tr.none` | গ্রাফের জন্য একই ধরনের অন্তত দুটি মান লাগবে। | A graph needs at least two values of the same kind. |  |
| `tr.latest` | সর্বশেষ | Latest |  |
| `tr.noUnit` | একক লেখা নেই | no unit written |  |
| `tr.chartLabel` | {name}: {n}টি মানের গ্রাফ। সব মান নিচের তালিকায় আছে। | {name}: graph of {n} values. Every value is in the table below. |  |
| `tr.notNumbers` | {n}টি ফল সংখ্যায় লেখা নয়, তাই গ্রাফে নেই; তালিকায় আছে। | {n} results aren't written as numbers, so they are in the table but not the graph. |  |
| `tr.table` | সব মান তালিকায় দেখুন | See every value in a table |  |
| `tr.date` | তারিখ | Date |  |
| `tr.value` | মান | Value |  |
| `tr.source` | উৎস | Source |  |

## rc

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `rc.title` | রেকর্ড যাচাই | Check my record |  |
| `rc.desc` | একই নথি দুবার, বাদ পড়া একক বা অমিল খুঁজে দেখুন | Find repeated documents, missing units and differences |  |
| `rc.intro` | রেকর্ডে কোথায় আবার চোখ বোলানো দরকার, তা এখানে দেখায়। এটি নিজে কিছু বদলায় না, রোগ বা চিকিৎসা নিয়েও কিছু বলে না। | This shows where your record needs another look. It changes nothing by itself and says nothing about illness or treatment. |  |
| `rc.clean` | এই পরীক্ষাগুলোতে কিছু পাওয়া যায়নি। তবু গুরুত্বপূর্ণ তথ্য আসল নথির সঙ্গে মিলিয়ে নিন। | These checks found nothing. Still compare important information with the original document. |  |
| `rc.found` | {n}টি জায়গা দেখে নেওয়া দরকার | {n} things to look at |  |
| `rc.review` | নথি যাচাই বাকি | Documents waiting for your check |  |
| `rc.review.what` | আপনি নিশ্চিত না করা পর্যন্ত এগুলোর তথ্য টাইমলাইনে যাবে না। | Their information won't reach the timeline until you confirm it. |  |
| `rc.failed` | নথি পড়া যায়নি | Documents that couldn't be read |  |
| `rc.failed.what` | খুলে তথ্য নিজে লিখুন, অথবা আবার পড়তে দিন। | Open them to type the information yourself or try reading again. |  |
| `rc.sameFile` | একই ফাইল একাধিকবার | The same file more than once |  |
| `rc.sameFile.what` | হুবহু একই ছবি বা ফাইল একাধিকবার দেওয়া হয়েছে। | Exactly the same picture or file was uploaded more than once. |  |
| `rc.sameEntry` | একই তথ্য একাধিকবার | The same entry more than once |  |
| `rc.sameEntry.what` | একই তারিখে হুবহু একই তথ্য আছে। একই নথি দুবার তোলা হয়ে থাকতে পারে। | The same date has exactly the same information. A document may have been added twice. |  |
| `rc.differ` | একই দিনে একই পরীক্ষার আলাদা ফল | Different results for one test on the same day |  |
| `rc.differ.what` | পরীক্ষাটি দুবার হয়ে থাকতে পারে, আবার লেখার ভুলও হতে পারে। আসল নথির সঙ্গে মিলিয়ে দেখুন। | The test may have been done twice, or one may be a mistake. Compare them with the original documents. |  |
| `rc.noUnit` | ফলের একক লেখা নেই | Results with no unit |  |
| `rc.noUnit.what` | একক ছাড়া সংখ্যার মানে বোঝা যায় না। আসল নথিতে আছে কি না দেখুন। | A number can't be understood without its unit. See if the original document has it. |  |
| `rc.noDose` | ওষুধ খাওয়ার নিয়ম লেখা নেই | Medicines with no instructions |  |
| `rc.noDose.what` | আসল নথিতে নিয়ম আছে কি না দেখুন। না থাকলে ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞেস করুন। | See if the original document has them. If not, ask your doctor or pharmacist. |  |
| `rc.shared` | একই উপাদান দুই নামে | One ingredient under two names |  |
| `rc.shared.what` | আলাদা নামের দুটি ওষুধে একই উপাদান থাকতে পারে। খুঁজতে ওষুধের নামগুলো সরকারি তালিকা ও RxNorm-এ মেলানো হয়; আপনার নাম বা পরিচয় পাঠানো হয় না। | Two medicines with different names can contain the same ingredient. To look, the medicine names are compared with the government list and RxNorm; your name and identity are not sent. |  |
| `rc.shared.look` | মিলিয়ে দেখুন | Compare them |  |
| `rc.shared.ask` | নিচের ওষুধগুলোতে একই উপাদান আছে। একসঙ্গে খাচ্ছেন কি না দেখুন, আর ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞেস করুন। নিজে থেকে কোনো ওষুধ বন্ধ করবেন না। | These medicines contain the same ingredient. See whether you take them together, and ask your doctor or pharmacist. Do not stop a medicine on your own. |  |
| `rc.shared.none` | যে নামগুলো মেলানো গেছে, সেগুলোতে একই উপাদান পাওয়া যায়নি। এর মানে এই নয় যে ওষুধগুলো একসঙ্গে নিরাপদ। | The names that could be compared share no ingredient. This does not mean the medicines are safe together. |  |
| `rc.shared.tooFew` | মেলানোর মতো অন্তত দুটি নাম তালিকায় পাওয়া যায়নি, তাই কিছু মেলানো হয়নি। | Fewer than two of the names were found in the list, so nothing was compared. |  |
| `rc.shared.unknown` | এই নামগুলো তালিকায় মেলানো যায়নি, তাই দেখা হয়নি: | These names were not found in the list, so they were not compared: |  |
| `rc.shared.newest` | শুধু সবচেয়ে নতুন {n}টি নাম মেলানো হয়েছে। | Only the newest {n} names were compared. |  |

## 2fa

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `2fa.title` | ফোনের কোড দিন | Enter the code from your phone |  |
| `2fa.verifyIntro` | ফোনের authenticator অ্যাপ খুলুন। SwasthyoID-এর নিচে যে ৬ অঙ্কের কোড দেখছেন, সেটি লিখুন। | Open the authenticator app on your phone and enter the 6-digit code shown under SwasthyoID. |  |
| `2fa.code` | অ্যাপের কোড | Code from the app |  |
| `2fa.codeHint` | ফোন কাছে না থাকলে আপনার একটি উদ্ধার কোড লিখুন। একটি উদ্ধার কোড একবারই চলে। | If your phone isn't with you, enter one of your recovery codes. Each one works once. |  |
| `2fa.continue` | এগিয়ে যান | Continue |  |
| `2fa.lostTitle` | ফোন আর উদ্ধার কোড দুটোই নেই? | Lost both your phone and your recovery codes? |  |
| `2fa.lost` | একজন অ্যাডমিনকে বলুন। তিনি আপনার এই ধাপটি মুছে দিলে পরের লগইনে নতুন ফোনে আবার চালু করতে পারবেন। | Ask an admin. Once they clear this step, you can set it up on a new phone the next time you sign in. |  |
| `2fa.enrolTitle` | দুই ধাপের লগইন চালু করুন | Turn on two-step sign-in |  |
| `2fa.why` | এই অ্যাকাউন্টে অন্যের তথ্য দেখা যায়। তাই পাসওয়ার্ডের সাথে আপনার ফোনের একটি কোডও লাগবে। এতে কোনো খরচ নেই। | This account can open other people's information, so it needs a code from your phone as well as the password. It costs nothing. |  |
| `2fa.step1` | ফোনে একটি authenticator অ্যাপ নিন, যেমন Google Authenticator, Microsoft Authenticator বা Aegis। সবগুলোই বিনামূল্যে। | Install an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or Aegis. They are all free. |  |
| `2fa.step2` | অ্যাপে নতুন অ্যাকাউন্ট যোগ করুন, আর এই QR স্ক্যান করুন। | Add a new account in the app and scan this QR code. |  |
| `2fa.qrAlt` | authenticator অ্যাপের জন্য QR কোড | QR code for the authenticator app |  |
| `2fa.samePhone` | অ্যাপটি এই ফোনেই থাকলে: | If the app is on this phone: |  |
| `2fa.openApp` | অ্যাপে খুলুন | Open it in the app |  |
| `2fa.key` | স্ক্যান না হলে এই কী অ্যাপে লিখুন: | If you can't scan it, type this key into the app: |  |
| `2fa.step3` | অ্যাপ যে ৬ অঙ্কের কোড দেখাচ্ছে, সেটি নিচে লিখুন। | Enter the 6-digit code the app shows below. |  |
| `2fa.codesTitle` | উদ্ধার কোডগুলো রেখে দিন | Keep your recovery codes |  |
| `2fa.codesBody` | ফোন হারালে এগুলো দিয়ে লগইন করবেন। প্রতিটি একবার চলে। এই পাতা ছাড়লে আর দেখানো হবে না, তাই কাগজে লিখে বা ফাইল করে নিরাপদ জায়গায় রাখুন। | Use these to sign in if you lose your phone. Each one works once. They won't be shown again after you leave this page, so write them down or save them as a file, somewhere safe. |  |
| `2fa.save` | ফাইল করে রাখুন | Save as a file |  |
| `2fa.kept` | কোডগুলো রেখে দিয়েছি | I have kept these codes |  |
| `2fa.accountTitle` | দুই ধাপের লগইন | Two-step sign-in |  |
| `2fa.on` | চালু আছে। উদ্ধার কোড বাকি {n}টি। | On. Recovery codes left: {n}. |  |
| `2fa.off` | বন্ধ আছে। চালু করলে লগইনের সময় ফোনের একটি কোডও লাগবে। | Off. When it is on, signing in also needs a code from your phone. |  |
| `2fa.move` | অন্য ফোনে চালু করুন | Set it up on another phone |  |
| `2fa.moveBody` | এগোলে এখনকার অ্যাপের কোড আর পুরোনো উদ্ধার কোড বন্ধ হবে, অন্য সব ডিভাইস থেকে লগআউট হবে, আর নতুন করে চালু করতে হবে। | This stops the codes of your current app and your old recovery codes, signs out every other device, and you then set it up again. |  |
| `2fa.moveDo` | পুরোনোটি বন্ধ করুন | Stop the old one |  |
| `2fa.reset` | দুই ধাপের লগইন মুছে দিন | Clear two-step sign-in |  |
| `2fa.resetAsk` | {name}-এর দুই ধাপের লগইন মুছে দেবেন? | Clear two-step sign-in for {name}? |  |
| `2fa.resetBody` | শুধু ফোন আর উদ্ধার কোড দুটোই হারালে করুন। আগে নিশ্চিত হোন যে সত্যিই তিনি নিজে বলছেন। তাঁর সব ডিভাইস থেকে লগআউট হবে। | Only when they have lost both their phone and their recovery codes. First make sure it really is them asking. They are signed out on every device. |  |
| `2fa.resetDone` | মুছে দেওয়া হয়েছে। {name} পরের লগইনে আবার চালু করবেন। | Cleared. {name} sets it up again the next time they sign in. |  |

## vitals

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `vitals.pulse` | নাড়ির গতি | Heart rate |  |
| `vitals.weight` | ওজন | Body weight |  |
| `vitals.title` | হোম ভাইটালস | Home vitals |  |
| `vitals.intro` | আপনি নিজে মাপা রিডিং এখানে লিখবেন। এগুলো সবসময় রোগীর নিজের দেওয়া তথ্য হিসেবে দেখাবে। এটি রোগনির্ণয় নয়। | Log readings you measured yourself. They always show as patient-reported. This isn't a diagnosis. |  |
| `vitals.type` | কী মাপলেন | What did you measure |  |
| `vitals.bp` | রক্তচাপ | Blood pressure |  |
| `vitals.glucose` | রক্তে শর্করা | Blood glucose |  |
| `vitals.systolic` | উপরের সংখ্যা (সিস্টোলিক) | Top number (systolic) |  |
| `vitals.diastolic` | নিচের সংখ্যা (ডায়াস্টোলিক) | Bottom number (diastolic) |  |
| `vitals.value` | মান | Value |  |
| `vitals.unit` | একক | Unit |  |
| `vitals.context` | কখন মেপেছেন | When you measured |  |
| `vitals.ctx.home` | বাসায় | At home |  |
| `vitals.ctx.resting` | বিশ্রামের পর | After resting |  |
| `vitals.ctx.fasting` | খালি পেটে | Fasting |  |
| `vitals.ctx.post_meal` | খাওয়ার পর | After a meal |  |
| `vitals.ctx.random` | যেকোনো সময় | Any time |  |
| `vitals.when` | তারিখ ও সময় | Date and time |  |
| `vitals.save` | সংরক্ষণ করুন | Save |  |
| `vitals.correcting` | আগের রিডিংটি সংশোধন করছেন। আগেরটি ইতিহাসে থেকে যাবে। | You're correcting an earlier reading. The earlier one stays in the history. |  |
| `vitals.cancelCorrect` | সংশোধন বাদ দিন | Cancel correction |  |
| `vitals.numbersOnly` | শুধু সংখ্যা লিখুন। | Enter numbers only. |  |
| `vitals.confirmAsk` | এই মানটি অস্বাভাবিক দেখাচ্ছে। সংখ্যা ও একক আবার দেখুন। | This value looks unusual. Check the number and the unit again. |  |
| `vitals.confirmYes` | হ্যাঁ, মানটি ঠিক আছে | Yes, the value is right |  |
| `vitals.confirmFix` | ঠিক করি | Let me fix it |  |
| `vitals.saved` | সংরক্ষিত হয়েছে। | Saved. |  |
| `vitals.notEvaluated` | এই রিডিংটি কোনো অনুমোদিত সীমার সাথে মেলানো হয়নি। কোনো উপসর্গ থাকলে ডাক্তারকে জানান। | This reading wasn't checked against an approved range. Tell a doctor about any symptoms. |  |
| `vitals.reason` | সংশোধনের কারণ | Reason for the correction |  |
| `vitals.correctedBecause` | সংশোধনের কারণ: {reason} | Corrected because: {reason} |  |
| `vitals.within` | রিডিংটি নির্ধারিত সীমার মধ্যে। কোনো উপসর্গ থাকলে ডাক্তারকে জানান। | The reading is within the configured range. Tell a doctor about any symptoms. |  |
| `vitals.flagged` | রিডিংটি নির্ধারিত সীমার বাইরে। | The reading is outside the configured range. |  |
| `vitals.critical` | জরুরি সতর্কতা | Urgent alert |  |
| `vitals.history` | আপনার রিডিং | Your readings |  |
| `vitals.none` | এখনো কোনো রিডিং নেই। | No readings yet. |  |
| `vitals.correct` | সংশোধন করুন | Correct |  |
| `vitals.older` | আগের সংস্করণ | Earlier versions |  |

## apt

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `apt.desc` | ডাক্তারের খালি সময় দেখে অনুরোধ পাঠান | Pick a doctor's free time and send a request |  |
| `apt.intro` | ডাক্তারের খালি সময় বেছে অনুরোধ পাঠান। ডাক্তার অনুমোদন দিলে তবেই অ্যাপয়েন্টমেন্ট পাকা হবে। | Pick a doctor's free time and send a request. It's booked only when the doctor approves it. |  |
| `apt.mine` | আমার অ্যাপয়েন্টমেন্ট | My appointments |  |
| `apt.none` | সামনে কোনো অ্যাপয়েন্টমেন্ট নেই। | You have no upcoming appointments. |  |
| `apt.new` | নতুন অনুরোধ | New request |  |
| `apt.noDoctors` | এখন কোনো ডাক্তারের খালি সময় নেই। পরে আবার দেখুন। | No doctor has a free time right now. Please check again later. |  |
| `apt.picked` | আপনি বেছেছেন: {when} | You picked: {when} |  |
| `apt.reason` | কেন দেখাতে চান (না লিখলেও চলবে) | Why you want to see the doctor (optional) |  |
| `apt.reasonHint` | অল্প কথায় লিখুন। ডাক্তার এটি দেখবেন। | A few words are enough. The doctor will see this. |  |
| `apt.shares` | পাঠালে {name} আপনার নাম, হেলথ আইডি, সময় আর এই লেখাটুকু দেখবেন। আপনার রেকর্ড দেখতে পাবেন না; তার জন্য আপনার আলাদা অনুমতি লাগবে। | If you send this, {name} sees your name, Health ID, the time and what you wrote here. They do not see your record: that needs a separate permission from you. |  |
| `apt.send` | অনুরোধ পাঠান | Send request |  |
| `apt.sent` | অনুরোধ পাঠানো হয়েছে। ডাক্তার উত্তর দিলে বিজ্ঞপ্তিতে জানবেন। | Request sent. You'll get a notice when the doctor answers. |  |
| `apt.status.requested` | উত্তরের অপেক্ষায় | Waiting for an answer |  |
| `apt.status.approved` | অনুমোদিত | Approved |  |
| `apt.status.declined` | ডাক্তার রাখতে পারেননি | The doctor could not take it |  |
| `apt.status.cancelled_by_patient` | আপনি বাতিল করেছেন | You cancelled it |  |
| `apt.status.cancelled_by_doctor` | ডাক্তার বাতিল করেছেন | The doctor cancelled it |  |
| `apt.status.lapsed` | সময় পেরিয়ে গেছে, উত্তর আসেনি | The time passed with no answer |  |
| `apt.status.doctor_unavailable` | এই ডাক্তারকে এখন পাওয়া যাচ্ছে না | This doctor is not available now |  |
| `apt.status.done` | সময় পার হয়েছে | The time has passed |  |
| `apt.approvedNote` | ডাক্তার এই সময়টি আপনার জন্য রেখেছেন। | The doctor has kept this time for you. |  |
| `apt.waitingNote` | এখনো পাকা হয়নি। ডাক্তারের উত্তরের অপেক্ষা করুন। | Not booked yet. Wait for the doctor's answer. |  |
| `apt.event` | ডাক্তারের অ্যাপয়েন্টমেন্ট (SwasthyoID) | Doctor's appointment (SwasthyoID) |  |
| `apt.cancel` | বাতিল করুন | Cancel appointment |  |
| `apt.cancelAsk` | {name}-এর সাথে এই অ্যাপয়েন্টমেন্ট বাতিল করবেন? | Cancel this appointment with {name}? |  |
| `apt.cancelYes` | হ্যাঁ, বাতিল করুন | Yes, cancel it |  |
| `apt.cancelled` | অ্যাপয়েন্টমেন্ট বাতিল হয়েছে। | The appointment is cancelled. |  |
| `apt.past` | আগের ও বাতিল হওয়া | Past and cancelled |  |
| `apt.urgent` | জরুরি হলে অ্যাপয়েন্টমেন্টের জন্য অপেক্ষা করবেন না, ৯৯৯-এ ফোন করুন। | If it's urgent, don't wait for an appointment. Call 999. |  |

## dapt

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `dapt.intro` | রোগী অনুরোধের সাথে যা পাঠিয়েছেন, এখানে শুধু তা-ই দেখা যায়। রেকর্ড দেখতে রোগীর আলাদা সম্মতি লাগবে। | This shows only what the patient sent with the request. To see the record you need a separate consent from the patient. |  |
| `dapt.list` | অনুরোধ ও অনুমোদিত সময় | Requests and approved times |  |
| `dapt.none` | কোনো অনুরোধ নেই। | No requests. |  |
| `dapt.reason` | রোগী লিখেছেন | The patient wrote |  |
| `dapt.noReason` | কিছু লেখেননি | Nothing |  |
| `dapt.approve` | অনুমোদন দিন | Approve |  |
| `dapt.decline` | রাখতে পারছি না | Decline |  |
| `dapt.askRecord` | রেকর্ডের সম্মতি চান | Ask for the record |  |
| `dapt.ask.decline` | {name}-এর অনুরোধ ফিরিয়ে দেবেন? | Decline {name}'s request? |  |
| `dapt.ask.cancel` | {name}-এর অ্যাপয়েন্টমেন্ট বাতিল করবেন? | Cancel {name}'s appointment? |  |
| `dapt.declineYes` | হ্যাঁ, ফিরিয়ে দিন | Yes, decline |  |
| `dapt.told` | রোগী app-এর বিজ্ঞপ্তিতে জানতে পারবেন, আর সময়টি আবার খালি হবে। | The patient gets a notice in the app, and the time becomes free again. |  |
| `dapt.done.approve` | অনুমোদন দেওয়া হয়েছে। রোগী বিজ্ঞপ্তিতে জানবেন। | Approved. The patient gets a notice. |  |
| `dapt.done.decline` | অনুরোধ ফিরিয়ে দেওয়া হয়েছে। রোগী বিজ্ঞপ্তিতে জানবেন। | Declined. The patient gets a notice. |  |
| `dapt.done.cancel` | বাতিল হয়েছে। রোগী বিজ্ঞপ্তিতে জানবেন। | Cancelled. The patient gets a notice. |  |
| `dapt.slots` | আমার খালি সময় | My free times |  |
| `dapt.date` | তারিখ | Date |  |
| `dapt.start` | শুরু | From |  |
| `dapt.end` | শেষ | To |  |
| `dapt.minutes` | প্রতি রোগীর জন্য সময় | Time for each patient |  |
| `dapt.nMinutes` | {n} মিনিট | {n} minutes |  |
| `dapt.open` | সময় খুলুন | Open these times |  |
| `dapt.opened` | {n}টি সময় খোলা হয়েছে। | Times opened: {n}. |  |
| `dapt.noSlots` | কোনো সময় খোলা নেই। তাই রোগীরা আপনাকে তালিকায় দেখছেন না। | No times are open, so patients don't see you in the list. |  |
| `dapt.taken` | নেওয়া | taken |  |
| `dapt.remove` | {time}: এই সময় সরান | Remove this time: {time} |  |
| `dapt.removed` | সময়টি সরানো হয়েছে। | The time is removed. |  |

## inbox

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `inbox.aptApproved` | {name} আপনার অ্যাপয়েন্টমেন্ট অনুমোদন করেছেন: {when}। | {name} approved your appointment: {when}. |  |
| `inbox.aptDeclined` | {name} এই সময়টি রাখতে পারেননি: {when}। অন্য সময় বেছে আবার অনুরোধ করতে পারেন। | {name} could not take this time: {when}. You can pick another time and ask again. |  |
| `inbox.aptCancelled` | {name} আপনার অ্যাপয়েন্টমেন্ট বাতিল করেছেন: {when}। | {name} cancelled your appointment: {when}. |  |
| `inbox.accountDeletion` | আপনার অ্যাকাউন্ট মুছে ফেলার অনুরোধ করা হয়েছে। আপনি না করে থাকলে এখনই অ্যাকাউন্ট পাতায় গিয়ে বাতিল করুন, আর পাসওয়ার্ড বদলান। | Deletion of your account was requested. If that wasn't you, go to the account page now, stop it, and change your password. |  |
| `inbox.passwordChanged` | আপনার পাসওয়ার্ড বদলানো হয়েছে, আর অন্য সব ডিভাইস থেকে লগআউট হয়েছে। আপনি না করে থাকলে আপনার পাসওয়ার্ড অন্য কেউ জানে। | Your password was changed and every other device was signed out. If this wasn't you, someone knows your password. |  |
| `inbox.phoneChanged` | আপনার অ্যাকাউন্টের মোবাইল নম্বর বদলানো হয়েছে। এখন থেকে নতুন নম্বর দিয়ে লগইন করতে হবে। আপনি না করে থাকলে আপনার পাসওয়ার্ড অন্য কেউ জানে: এখনই বদলান। | Your account's mobile number was changed. Sign in with the new number from now on. If this wasn't you, someone knows your password: change it now. |  |
| `inbox.vaccineDate` | টিকার সূচির একটি তারিখ এসেছে। কোনটি, টিকার পাতায় দেখুন। | A date of the vaccination schedule has come. See which one on the vaccination page. |  |
| `inbox.handover` | যাঁর রেকর্ড রাখতেন, তিনি এখন নিজেই তা চালাচ্ছেন | Someone whose record you kept now runs it themselves |  |
| `inbox.empty` | কোনো বিজ্ঞপ্তি নেই। | No notifications. |  |
| `inbox.new` | নতুন | New |  |
| `inbox.read` | পড়া হয়েছে | Mark as read |  |
| `inbox.consent` | {name} আপনার রেকর্ড দেখতে চেয়েছেন ({what})। আপনি কোড না বললে বা QR-এ অনুমতি না দিলে কিছুই শেয়ার হবে না। | {name} asked to see your record ({what}). Nothing is shared unless you tell them the code or approve their QR. |  |
| `inbox.caregiver` | {name} আপনার পরিচর্যাকারী হতে চান ({what})। | {name} asked to be your caregiver ({what}). |  |
| `inbox.assist` | স্বাস্থ্যকর্মী {name} আপনাকে সাহায্য করার অনুমতি চেয়েছেন। আপনি কোড না বললে কিছুই খুলবে না। | Health worker {name} asked to help you. Nothing opens unless you tell them the code. |  |
| `inbox.consentGranted` | আপনার অনুমতিতে {name} এখন আপনার রেকর্ড দেখতে পারেন ({what})। | With your permission, {name} can now see your record ({what}). |  |
| `inbox.caregiverGranted` | আপনার অনুমতিতে {name} এখন আপনার পরিচর্যাকারী ({what})। | With your permission, {name} is now your caregiver ({what}). |  |
| `inbox.newDevice` | নতুন ডিভাইস থেকে আপনার অ্যাকাউন্টে লগইন হয়েছে: {device}। আপনি না করে থাকলে “আরও” পাতায় গিয়ে ওই সেশন এখনই বন্ধ করুন। | Your account was signed in to on a new device: {device}. If this wasn't you, go to the More page and end that session now. |  |
| `inbox.emergency` | জরুরি প্রবেশ: {name} {facility}-এ আপনার জরুরি কার্ড খুলেছেন। | Emergency access: {name} opened your emergency card at {facility}. |  |
| `inbox.security` | নিরাপত্তা বিজ্ঞপ্তি। এটি বন্ধ করা যায় না। | Security notice. It can't be switched off. |  |
| `inbox.answer` | সম্মতি পাতায় উত্তর দিন | Answer on the Consent page |  |
| `inbox.history` | প্রবেশের ইতিহাস দেখুন | See access history |  |
| `inbox.readings` | আপনার রিডিং দেখুন | See your readings |  |
| `inbox.reminder` | {time}: আপনার ঠিক করা রিমাইন্ডারের সময় হয়েছে। | {time}: it's time for a reminder you set. |  |
| `inbox.medicineLow` | আপনার গোনা একটি ওষুধ ফুরিয়ে আসছে। কোনটি, রিমাইন্ডারের পাতায় দেখুন। | A medicine you count is running low. See which one on the reminders page. |  |
| `inbox.reportedAllergy` | আপনার বলা একটি এলার্জির সাথে আপনার কাগজের একটি ওষুধ মিলেছে। খাওয়ার আগে ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞেস করুন। | An allergy you told us of fits a medicine on your papers. Ask a doctor or pharmacist before you take it. |  |
| `inbox.openAllergy` | কোন ওষুধ, দেখুন | See which medicine |  |
| `inbox.openReminders` | রিমাইন্ডার দেখুন | See reminders |  |

## cat

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cat.appointment` | অ্যাপয়েন্টমেন্টের অনুরোধ | Appointment request |  |
| `cat.timeline` | টাইমলাইন | timeline |  |
| `cat.documents` | নথি | documents |  |
| `cat.safety` | নিরাপত্তা তথ্য | safety information |  |
| `cat.upload_documents` | নথি আপলোড | upload documents |  |
| `cat.view_documents` | নথি দেখা | view documents |  |
| `cat.view_timeline` | টাইমলাইন দেখা | view timeline |  |
| `cat.vitals` | মাপ লেখা | home readings |  |
| `cat.triage` | লক্ষণ মিলিয়ে দেখা | symptom check |  |

## consent

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `consent.booked` | আপনার নাম ও অনুরোধ দেখতে পারেন: {name}। রেকর্ড নয়। | Can see your name and request: {name}. Not your record. |  |
| `consent.title` | আপনার রেকর্ড কে দেখতে পারেন | Who can see your record |  |
| `consent.parts` | এই পাতার অংশ | Parts of this page |  |
| `consent.tab.now` | এখন | Now |  |
| `consent.tab.requests` | অনুরোধ | Requests |  |
| `consent.tab.past` | আগের ও সেটিং | Past and settings |  |
| `consent.nobody` | এখন কাউকে অনুমতি দেওয়া নেই। | You have not given anyone permission right now. |  |
| `consent.can` | আপনি এগুলোর অনুমতি দিয়েছেন: | You allowed: |  |
| `consent.left` | সময় বাকি | Time left |  |
| `consent.phoneTail` | ফোন …{tail} | Phone …{tail} |  |
| `consent.doctors` | ডাক্তার যারা আপনার রেকর্ড দেখতে পারেন | Doctors who can see your record |  |
| `consent.noDoctors` | এখন কোনো ডাক্তারের প্রবেশাধিকার নেই। | No doctor has access right now. |  |
| `consent.expires` | শেষ হবে: {date} | Ends: {date} |  |
| `consent.sees` | দেখতে পারেন: {what} | Can see: {what} |  |
| `consent.revoke` | প্রবেশ বন্ধ করুন | Stop access |  |
| `consent.revokeHint` | চাপলে আগে একবার জিজ্ঞেস করা হবে। | You will be asked once more first. |  |
| `consent.revokeAsk` | {name}-এর প্রবেশ এখনই বন্ধ করবেন? পরের অনুরোধ থেকেই আটকে যাবে। | Stop {name}'s access now? Their next request is refused. |  |
| `consent.revokeYes` | হ্যাঁ, বন্ধ করুন | Yes, stop it |  |
| `consent.revoked` | প্রবেশ বন্ধ হয়েছে। | Access stopped. |  |
| `consent.pending` | অপেক্ষায় থাকা অনুরোধ | Waiting requests |  |
| `consent.noPending` | কোনো অনুরোধ অপেক্ষায় নেই। | No requests are waiting. |  |
| `consent.pendingDoctor` | {name} আপনার রেকর্ড দেখতে চান। রাজি থাকলে কোডটি শুধু তাঁকেই বলুন। রাজি না থাকলে কোড বলবেন না। | {name} wants to see your record. If you agree, tell only them the code. If you don't, don't share it. |  |
| `consent.pendingDoctorQr` | {name} QR দিয়ে আপনার রেকর্ড দেখতে চেয়েছেন। রাজি থাকলে ডাক্তার সামনে থাকা অবস্থায় তাঁর QR স্ক্যান করুন বা কোডটি ওপরে লিখে অনুমতি দিন। রাজি না থাকলে কিছু করবেন না। | {name} asked by QR to see your record. If you agree, scan their QR or type their code above while they're with you. If you don't, do nothing. |  |
| `consent.pendingAssist` | স্বাস্থ্যকর্মী {name} আপনাকে সাহায্য করতে চান: কাগজ তোলা, মাপ লেখা ও লক্ষণ মিলিয়ে দেখা। তিনি সামনে থাকলে এবং আপনি রাজি থাকলে কোডটি তাঁকে বলুন। রাজি না থাকলে কোড বলবেন না। | Health worker {name} wants to help you: upload papers, record readings and check symptoms. If they are with you and you agree, tell them the code. If you don't, don't share it. |  |
| `consent.code` | আপনার কোড | Your code |  |
| `consent.codeGone` | এই অনুরোধের কোড আর কাজ করবে না। দরকার হলে তাঁকে আবার অনুরোধ পাঠাতে বলুন। | The code for this request no longer works. If it's still needed, ask them to send the request again. |  |
| `consent.codeOr` | অথবা সামনে থাকলে কোডটি তাঁকে বলুন। | Or, if they are with you, tell them the code. |  |
| `consent.caregivers` | পরিচর্যাকারী | Caregivers |  |
| `consent.caregiverAsk` | {name} (ফোন …{tail}) {days} দিনের জন্য অনুমতি চান: {what} | {name} (phone …{tail}) asks for {days} days: {what} |  |
| `consent.approve` | অনুমতি দিন | Allow |  |
| `consent.decline` | রাজি নই | Decline |  |
| `consent.past` | আগের সম্মতি | Earlier consents |  |
| `consent.status.expired` | মেয়াদ শেষ | Expired |  |
| `consent.status.revoked` | বন্ধ করা হয়েছে | Stopped |  |
| `consent.status.declined` | অস্বীকার করা হয়েছে | Declined |  |
| `consent.status.suspended` | স্থগিত | Suspended |  |
| `consent.status.active` | সক্রিয় | Active |  |
| `consent.status.pending` | অপেক্ষায় | Waiting |  |

## ask

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `ask.introAi` | নিজের ভাষায় প্রশ্ন করুন। AI আপনার রেকর্ডের কোন লেখাটি মেলে তা খুঁজে দেয়। তারিখ, ওষুধ ও মাপ বসানো হয় সরাসরি আপনার রেকর্ড থেকে। | Ask in your own words. The AI finds which entries in your record match. Dates, medicines and readings are filled in straight from your record. |  |
| `ask.ai` | AI দিয়ে প্রশ্ন বুঝতে দিন | Let AI understand my questions |  |
| `ask.aiNote` | চালু করলে আপনার প্রশ্ন আর রেকর্ডের তথ্য (তারিখ, ওষুধ ও মাত্রা, পরীক্ষার ফল, মাপ, অ্যালার্জি, টিকা) একটি ক্লাউড AI সেবায় যাবে। আপনার নাম, ফোন, হেলথ আইডি, ডাক্তার বা হাসপাতালের নাম যাবে না। প্রশ্নের মধ্যেও এসব লিখবেন না। ফ্রি AI সেবা এই লেখা রেখে দিতে পারে, তাই এখন শুধু কাল্পনিক তথ্যে ব্যবহার করুন। যেকোনো সময় বন্ধ করতে পারেন। | If you turn this on, your question and the facts in your record (dates, medicines and doses, test results, readings, allergies, vaccines) go to a cloud AI service. Your name, phone, Health ID and the names of doctors and hospitals are not sent. Don't write them in your question either. A free AI service may keep this text, so for now use it with made-up data only. You can turn it off at any time. |  |
| `ask.wait` | AI-ও মিলিয়ে দেখছে। এক মিনিট পর্যন্ত লাগতে পারে। | The AI is looking too. This can take up to a minute. |  |
| `ask.by` | বাক্যটি AI সাজিয়েছে, তথ্যগুলো আপনার রেকর্ডের। নিচের লেখার সাথে মিলিয়ে নিন। | AI put the sentence together; the facts are from your record. Check them against the entries below. |  |
| `ask.noWords` | আপনার প্রশ্নের সাথে মেলে রেকর্ডের এই লেখাগুলো: | These entries in your record match your question: |  |
| `ask.advice` | এর উত্তর রেকর্ডে লেখা থাকে না। কী করা উচিত বা এর মানে কী, তা AI বলে না। ডাক্তারকে জিজ্ঞেস করুন। | Your record does not say this. The AI does not tell you what to do or what something means. Please ask a doctor. |  |
| `ask.byWords` | আপাতত আপনার রেকর্ডে শব্দ মিলিয়ে খোঁজা হয়েছে। | For now, this comes from searching your record by words. |  |
| `ask.leftOut` | সবচেয়ে পুরোনো {n}টি লেখা AI-কে দেখানো হয়নি। | The AI was not shown your {n} oldest entries. |  |
| `ask.title` | রেকর্ড থেকে জানুন | Ask your record |  |
| `ask.desc` | প্রশ্ন লিখুন, আপনার রেকর্ডে যা লেখা আছে তা দেখুন | Type a question and see what your record says |  |
| `ask.intro` | উত্তর আসে শুধু আপনার মিলিয়ে নেওয়া রেকর্ড থেকে, যেমন লেখা আছে ঠিক তেমন। কোনো AI এখানে ব্যাখ্যা বা পরামর্শ দেয় না। | Answers come only from your checked record, exactly as written. No AI explains or advises here. |  |
| `ask.label` | কী জানতে চান? | What do you want to know? |  |
| `ask.go` | খুঁজুন | Find |  |
| `ask.examples` | যেমন: | For example: |  |
| `ask.ex.bp` | আমার শেষ প্রেশার কত ছিল? | What was my last blood pressure? |  |
| `ask.ex.meds` | আমাকে কী কী ওষুধ দেওয়া হয়েছে? | What medicines was I given? |  |
| `ask.ex.allergy` | আমার কোনো অ্যালার্জি লেখা আছে? | Do I have an allergy on record? |  |
| `ask.found` | আপনার রেকর্ডে যা লেখা আছে | What your record says |  |
| `ask.count` | মিলেছে: {n}, নতুনটি আগে | Found: {n}, newest first |  |
| `ask.nothing` | রেকর্ডে এ বিষয়ে কিছু পাওয়া যায়নি। তার মানে এই নয় যে বিষয়টি নেই; হয়তো কাগজটি এখনো তোলা হয়নি। | Nothing about this was found in your record. That doesn't mean there is nothing: the paper may not have been added yet. |  |
| `ask.more` | বাকিগুলো টাইমলাইনে দেখুন | See the rest on the timeline |  |
| `ask.papers` | নিচের কাগজে থাকতে পারে, খুলে দেখুন। সেখানকার লেখা আলাদা করে রেকর্ডে ওঠেনি: | It may be in these papers, please open them. What they say was not added to your record as separate entries: |  |
| `ask.others` | আরও মিলেছে: {n} | Also found: {n} |  |
| `ask.unread` | এখনো মিলিয়ে নেওয়া হয়নি এমন নথি: {n}। সেগুলোর তথ্য এই উত্তরে নেই। | Documents not checked yet: {n}. They aren't part of this answer. |  |
| `ask.consult` | এর মানে কী বা কী করা উচিত, তা ডাক্তারকে জিজ্ঞেস করুন। | Ask a doctor what this means or what to do. |  |

## history

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `history.told` | প্রশ্ন ও তথ্য পাঠানো হয়েছে | Question and facts sent |  |
| `history.title` | কে কখন আপনার তথ্য দেখেছেন | Who saw your information, and when |  |
| `history.empty` | এখনো কেউ দেখেননি। | Nobody has looked yet. |  |
| `history.allow` | অনুমতি পেয়েছেন | Allowed |  |
| `history.deny` | আটকানো হয়েছে | Blocked |  |
| `history.asked` | অনুমতি চেয়েছেন | Asked for access |  |
| `history.ended` | প্রবেশ শেষ হয়েছে | Access ended |  |
| `history.sent` | ছবি পাঠানো হয়েছে | Photos sent |  |
| `history.whichDocument` | কোন নথি দেখুন | See which document |  |
| `history.cloudAi` | ক্লাউড AI | Cloud AI |  |
| `history.someone` | অজানা ব্যবহারকারী | Unknown user |  |
| `history.part.summary` | সারাংশ | Summary |  |
| `history.part.timeline` | টাইমলাইন | Timeline |  |
| `history.part.search` | খোঁজ | Search |  |
| `history.part.safety` | নিরাপত্তা সতর্কতা | Safety alerts |  |
| `history.part.thresholds` | ভাইটালের সীমা | Vital thresholds |  |
| `history.part.documents` | নথি | Documents |  |
| `history.times` | {n} বার | {n} times |  |

## say

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `say.start` | মুখে বলুন | Speak |  |
| `say.stop` | থামুন | Stop |  |
| `say.listening` | শুনছি, বলুন। | Listening. Please speak. |  |
| `say.ask` | মুখে বলে লিখবেন? | Write by speaking? |  |
| `say.where` | আপনার কথা লেখায় বদলাতে ব্রাউজার সেটি তার নির্মাতার (যেমন Google) সেবায় পাঠাতে পারে। SwasthyoID কোনো শব্দ রাখে না। নাম, ফোন নম্বর বা গোপন কিছু বলবেন না। | To turn your speech into text, your browser may send it to its maker's service (Google, for example). SwasthyoID keeps no sound. Don't say names, phone numbers or anything secret. |  |
| `say.yes` | ঠিক আছে, বলব | OK, I'll speak |  |
| `say.check` | লেখাটি দেখে নিন, ভুল থাকলে ঠিক করুন। | Check the text and fix any mistakes. |  |
| `say.blocked` | মাইক্রোফোন বন্ধ আছে। ব্রাউজারের সেটিংসে অনুমতি দিন, অথবা হাতে লিখুন। | The microphone is blocked. Allow it in your browser's settings, or type instead. |  |
| `say.failed` | কথা বোঝা যায়নি। আবার বলুন, অথবা হাতে লিখুন। | We couldn't make out the words. Try again, or type instead. |  |

## listen

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `listen.start` | এই পাতা শুনুন | Listen to this page |  |
| `listen.stop` | পড়া থামান | Stop reading |  |
| `listen.none` | এই ফোনে বাংলা পড়ার কণ্ঠ নেই। ফোনের সেটিংসে “Text-to-speech” খুঁজে বাংলা কণ্ঠ যোগ করলে শোনা যাবে। | This phone has no English voice. Look for "Text-to-speech" in the phone's settings and add one. |  |

## off

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `off.title` | ইন্টারনেট ছাড়া দেখা | View without internet |  |
| `off.intro` | ইন্টারনেট না থাকলেও এই ফোনে আপনার রেকর্ড, চালু রিমাইন্ডার আর সামনের অ্যাপয়েন্টমেন্ট পড়তে পারবেন। খুলতে লাগবে একটি PIN। নথির ছবি এতে থাকে না। | Read your record, active reminders and upcoming appointments on this phone with no internet. You open it with a PIN. Photos of documents are not included. |  |
| `off.warn` | শুধু নিজের ফোনে চালু করুন, আর ফোনে লক রাখুন। কপিটি এই ফোনেই তালাবদ্ধ করে রাখা হয়। আপনি লগআউট করলে বা কেউ বারবার ভুল PIN দিলে সেটি মুছে যায়। PIN ভুলে গেলে কপিটি মুছে নতুন করে চালু করুন। | Turn this on only on your own phone, and keep the phone locked. The copy is kept locked on this phone. It is deleted when you sign out, or after too many wrong PINs. If you forget the PIN, delete the copy and turn it on again. |  |
| `off.pin` | PIN | PIN |  |
| `off.again` | PIN আবার লিখুন | Type the PIN again |  |
| `off.weak` | অন্তত {n} অক্ষরের PIN দিন। একই অঙ্ক বারবার বা পরপর অঙ্ক দেবেন না। | Use at least {n} characters. Don't repeat one digit or use digits in a row. |  |
| `off.differ` | দুইবারের PIN মেলেনি। | The two PINs are not the same. |  |
| `off.full` | এই ব্রাউজারে কপি রাখা গেল না। ফোনে জায়গা আছে কি না দেখুন, আর প্রাইভেট ট্যাব হলে সাধারণ ট্যাবে খুলুন। | This browser could not keep the copy. Check that the phone has space, and use a normal tab if this is a private one. |  |
| `off.turnOn` | চালু করুন | Turn on |  |
| `off.on` | চালু আছে। শেষ হালনাগাদ: {at} | On. Last updated: {at} |  |
| `off.open` | নিজের কপি খুলুন | Open my copy |  |
| `off.delete` | কপি মুছুন | Delete the copy |  |
| `off.deleteAsk` | এই ফোনের কপি মুছবেন? | Delete the copy on this phone? |  |
| `off.deleteBody` | আপনার আসল রেকর্ড থাকবে, শুধু এই ফোনের কপিটি মুছে যাবে। | Your record stays. Only the copy on this phone is deleted. |  |
| `off.gone` | ইন্টারনেট নেই। | No internet. |  |
| `off.asOf` | এটি {at} সময়ের কপি। এর পরে রেকর্ডে কিছু যোগ বা বদল হয়ে থাকলে এখানে নেই। | This copy is from {at}. Anything added or changed later is not here. |  |
| `off.wrong` | PIN মেলেনি। আর {n} বার চেষ্টা করা যাবে, তারপর কপিটি মুছে যাবে। | Wrong PIN. {n} tries left before the copy is deleted. |  |
| `off.deleted` | কপিটি মুছে গেছে। আপনার আসল রেকর্ড ঠিক আছে। ইন্টারনেট এলে লগ ইন করে আবার চালু করুন। | The copy was deleted. Your record itself is safe. Sign in when you have internet and turn it on again. |  |
| `off.none` | এই ফোনে কোনো কপি নেই। ইন্টারনেট এলে লগ ইন করে “আরও” পাতা থেকে চালু করুন। | There is no copy on this phone. Sign in when you have internet and turn it on from the "More" page. |  |
| `off.show` | খুলুন | Open |  |
| `off.close` | কপি বন্ধ করুন | Close the copy |  |
| `off.empty` | কিছু নেই। | Nothing here. |  |
| `off.back` | ইন্টারনেট থাকলে অ্যাপে যান | Go to the app (needs internet) |  |
| `off.link` | ইন্টারনেট ছাড়া নিজের কপি দেখুন | View my copy without internet |  |

## capture

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `capture.title` | নথি তুলুন | Capture a document |  |
| `capture.type` | নথির ধরন | Document type |  |
| `capture.files` | পাতার ছবি বা PDF (মোট এক থেকে দশ পাতা; JPEG, PNG বা PDF; প্রতিটি ফাইল সর্বোচ্চ ১০ MB) | Page photos or a PDF (one to ten pages in all; JPEG, PNG or PDF; up to 10 MB each) |  |
| `capture.tooMany` | আপনি {n}টি ফাইল বেছেছেন। একবারে সর্বোচ্চ ১০টি দেওয়া যায়, তাই কিছু আপলোড হয়নি। আবার বেছে নিন। | You picked {n} files. One upload takes 10 at most, so nothing was uploaded. Choose again. |  |
| `capture.tooBig` | {name} ফাইলটি ১০ MB-এর চেয়ে বড়, তাই কিছু আপলোড হয়নি। ছোট ফাইল বেছে নিন। | {name} is larger than 10 MB, so nothing was uploaded. Choose a smaller file. |  |
| `capture.tip` | কাগজটি সমান জায়গায় রাখুন, পর্যাপ্ত আলোতে পুরো পাতা ফ্রেমে নিন। | Lay the paper flat and fit the whole page in good light. |  |
| `capture.upload` | আপলোড করুন | Upload |  |
| `capture.uploading` | আপলোড হচ্ছে… | Uploading… |  |
| `capture.poor` | কিছু পাতার ছবি ভালো হয়নি | Some page photos didn't come out well |  |
| `capture.retake` | আবার ছবি তুলুন | Retake photos |  |
| `capture.anyway` | তবুও আপলোড করুন | Upload anyway |  |
| `capture.anywayNote` | তবুও আপলোড করলে নথিটি পড়ার চেষ্টা হবে; ভুল পড়লে আপনি যাচাইয়ের সময় ঠিক করবেন। | If you upload anyway, it's still read; you fix any mistakes when you check it. |  |
| `capture.yourDocs` | আপনার নথি | Your documents |  |
| `capture.noDocs` | এখনো কোনো নথি নেই। প্রথম প্রেসক্রিপশনটি তুলুন। | No documents yet. Capture your first prescription. |  |
| `capture.samples` | নিজের কাগজ হাতে নেই? বানানো নমুনা দিয়ে দেখুন | No paper at hand? Try a made-up sample |  |
| `capture.samplesNote` | এই চারটি কাগজ বানানো; ডাক্তার, ওষুধ, নাম সব কাল্পনিক। একটি বেছে আপলোড করলে সেটি তখনই পড়া হবে, আগে থেকে রাখা উত্তর দেখানো হয় না। দেখা শেষে “বাতিল” করলে আপনার টাইমলাইনে কিছু যোগ হবে না। | These four papers are made up: the doctors, medicines and names are invented. Pick one and upload it, and it is read right then; no stored answer is shown. Reject it when you're done and nothing is added to your timeline. |  |
| `capture.sample.bangla-printed` | ছাপা বাংলা | Printed Bangla |  |
| `capture.sample.mixed-handwriting` | হাতের লেখার মতো, বাংলা-ইংরেজি মেশানো | Handwriting style, Bangla and English |  |
| `capture.sample.english-handwriting` | হাতের লেখার মতো, ইংরেজি | Handwriting style, English |  |
| `capture.sample.tilted-photo` | বাঁকা করে তোলা ছবি | A tilted photo |  |
| `capture.sent` | নথি পাঠানো হয়েছে। | The document was sent. |  |

## q

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `q.image_blurry` | ঝাপসা | Blurry |  |
| `q.image_glare` | অতিরিক্ত আলো | Glare |  |
| `q.image_low_contrast` | লেখা অস্পষ্ট | Faint text |  |
| `q.image_skewed` | বাঁকা | Tilted |  |
| `q.image_too_small` | রেজোলিউশন কম | Low resolution |  |

## docpage

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `docpage.uploaded` | নথিটি পড়ার অপেক্ষায় আছে। এই পাতা নিজে থেকে আপডেট হবে। চাইলে নিজে তথ্যগুলো লিখে দিতে পারেন। | Waiting to be read. This page updates by itself. You can also enter the details yourself. |  |
| `docpage.extracting` | নথিটি পড়া হচ্ছে। এই পাতা নিজে থেকে আপডেট হবে। | The document is being read. This page updates by itself. |  |
| `docpage.failed` | কাগজটি পড়া যায়নি। আবার চেষ্টা করুন, অথবা নিজে লিখে দিন। | The paper couldn't be read. Try again, or type it yourself. |  |
| `docpage.verified` | এই নথি যাচাই হয়েছে এবং আপনার টাইমলাইনে আছে। | This document is verified and on your timeline. |  |
| `docpage.rejected` | এই নথি বাতিল করা হয়েছে। এটি টাইমলাইনে নেই। | This document was rejected. It isn't on your timeline. |  |
| `docpage.refresh` | আবার দেখুন | Check again |  |
| `docpage.manual` | নিজে লিখে দিন | Enter it yourself |  |
| `docpage.retry` | আবার পড়ার চেষ্টা করুন | Try reading again |  |
| `docpage.nothingRead` | ছবি থেকে কোনো লেখা পড়া যায়নি। আলো দিয়ে সোজা করে আবার ছবি তুলুন, আবার পড়ান, অথবা নিচে নিজে লিখুন। | Nothing could be read from the photo. Take it again straight and in good light, read it again, or type it below. |  |
| `docpage.duplicate` | এই একই ছবি আগে একবার মিলিয়ে রেকর্ডে রাখা হয়েছে। তাই এটি আবার নিশ্চিত করা যাবে না; নিচে "নথিটি বাতিল করুন" চাপুন। | These same photos were already checked and saved in the record, so this copy can't be confirmed again. Press "Reject this document" below. |  |
| `docpage.duplicateLink` | আগেরটি দেখুন | See the earlier one |  |

## verify

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `verify.image` | নথির ছবি | Document photo |  |
| `verify.imageAlt` | পাতা {n}-এর ছবি | Photo of page {n} |  |
| `verify.nameMismatch` | নথিতে ছাপা নামটি আপনার নিবন্ধিত নামের সাথে মেলেনি। নথিটি আপনার কি না দেখে নিন। | The name printed on the document doesn't match your registered name. Make sure it's yours. |  |
| `verify.reject` | নথিটি বাতিল করুন | Reject this document |  |
| `verify.rejectAsk` | এই নথি বাতিল করবেন? এটি আপনার টাইমলাইনে যাবে না। | Reject this document? It won't go on your timeline. |  |
| `verify.rejectYes` | হ্যাঁ, বাতিল করুন | Yes, reject it |  |
| `verify.done` | নিশ্চিত হয়েছে। তথ্যগুলো এখন আপনার টাইমলাইনে। | Confirmed. The details are now on your timeline. |  |
| `verify.toTimeline` | টাইমলাইন দেখুন | View timeline |  |
| `verify.doneForPatient` | নিশ্চিত হয়েছে। তথ্যগুলো এখন রোগীর টাইমলাইনে আছে। | Confirmed. The details are now on the patient's timeline. |  |

## reading

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `reading.title` | কাগজের লেখা | What the paper says |  |
| `reading.steps` | পড়ার অবস্থা | Processing status |  |
| `reading.step.uploading` | আপলোড | Uploading |  |
| `reading.step.processing` | প্রস্তুত করা | Processing |  |
| `reading.step.extracting` | লেখা পড়া | Extracting |  |
| `reading.step.completed` | পড়া শেষ | Completed |  |
| `reading.step.failed` | পড়া যায়নি | Failed |  |
| `reading.step.done` | (হয়েছে) | (done) |  |
| `reading.step.now` | (চলছে) | (in progress) |  |
| `reading.step.next` | (বাকি) | (to come) |  |
| `reading.views` | কোনটি দেখবেন | Which view |  |
| `reading.view.full` | পুরো লেখা | Complete extraction |  |
| `reading.view.short` | সহজ সারাংশ | Simplified summary |  |
| `reading.textHint` | ছবির সাথে মিলিয়ে দেখুন। ভুল থাকলে এখানেই ঠিক করুন। [অস্পষ্ট] মানে লেখাটি নিশ্চিত হয়ে পড়া যায়নি। | Compare it with the photo and correct it right here. [Unclear] means the writing could not be read for certain. |  |
| `reading.typeHint` | কাগজ দেখে এখানে লিখুন, প্রতিটি কথা আলাদা লাইনে। যেমন: তারিখ: ১২/১১/২০২৬, পরের লাইনে ওষুধের নাম ও নিয়ম (১+০+১, ৭ দিন)। | Type what the paper says, one thing on each line. For example: Date: 12/11/2026, then on the next line a medicine and how to take it (1+0+1, 7 days). |  |
| `reading.leftSave` | ইতিহাসে রাখার আগে {n}টি জায়গা ঠিক করুন | Settle these before saving: {n} |  |
| `reading.leftHint` | কাগজে যা লেখা আছে সেটি বেছে নিন। ভুল থাকলে “ঠিক করুন” চেপে ঠিক লেখাটি লিখুন। | Choose what the paper says. If something is wrong, press “Correct it” and write what is right. |  |
| `reading.sure` | কাগজে এটাই লেখা | The paper says this |  |
| `reading.fix` | ঠিক করুন | Correct it |  |
| `reading.fixLabel` | কাগজে যা লেখা আছে | What the paper says |  |
| `reading.fixHint` | দিনে কতবার আর কতদিন একসাথে লেখা যায়, যেমন: ১+০+১ ৭ দিন | How often and for how long can go together, for example: 1+0+1 7 days |  |
| `reading.fixDone` | এটাই ঠিক | This is right |  |
| `reading.removeLine` | মুছে দিন | Remove |  |
| `reading.toAdvice` | এটি সাধারণ পরামর্শ | This is general advice |  |
| `reading.show` | ছবিতে দেখুন | See it on the photo |  |
| `reading.noOwner` | এটি কোন ওষুধের, তা বোঝা যাচ্ছে না। উপরের লেখায় ওষুধের নামের ঠিক নিচে রাখুন। | It isn't clear which medicine this belongs to. Put it right under its medicine in the text above. |  |
| `reading.addDate` | তারিখ লিখুন | Write the date |  |
| `reading.copy` | লেখা কপি করুন | Copy text |  |
| `reading.clear` | সব মুছুন | Clear |  |
| `reading.restore` | আগের লেখা ফেরত আনুন | Bring back the text |  |
| `reading.save` | ইতিহাসে রাখুন | Save to patient history |  |
| `reading.againAsk` | কাগজটি আবার পড়াবেন? কয়েক মিনিট লাগতে পারে, আর এখানে যা বদলেছেন তা থাকবে না। | Read the paper again? It can take a few minutes, and your changes here will be lost. |  |
| `reading.againYes` | হ্যাঁ, আবার পড়ান | Yes, read it again |  |
| `reading.history` | ইতিহাসে যা যাবে | What goes into the history |  |
| `reading.historyHint` | শুধু এগুলো ইতিহাসে যাবে। প্রতিটি কাগজের সাথে মিলিয়ে টিক দিন। | Only these go into the history. Match each one with the paper and tick it. |  |
| `reading.historyNone` | এই ধরনের নথি থেকে ইতিহাসে আলাদা কোনো তথ্য যায় না। ছবি ও লেখা একসাথে রাখা থাকবে। | Nothing from this kind of document goes into the history on its own. The photo and the text are kept together. |  |
| `reading.noMedicine` | এই লেখায় কোনো ওষুধ পাওয়া যায়নি। কাগজে ওষুধ থাকলে ফিরে গিয়ে লিখুন। | No medicine was found in this text. If the paper has one, go back and write it. |  |
| `reading.medicine` | ওষুধ | Medicine |  |
| `reading.matched` | কাগজের সাথে মিলেছে | Matches the paper |  |
| `reading.ticksLeft` | আরও {n}টি মেলানো বাকি | {n} left to match |  |
| `reading.back` | লেখায় ফিরুন | Back to the text |  |
| `reading.keep` | মিলেছে, রাখুন | They match, save |  |
| `reading.keepOther` | লেখাটি রাখুন | Keep the text |  |
| `reading.summary` | সহজ সারাংশ (যাচাই করা হয়নি) | Short summary (not checked) |  |
| `reading.summaryMeta` | AI-তৈরি। এই পাতায় এইমাত্র যা বদলেছেন তা এতে নেই। এটি রোগনির্ণয় বা পরামর্শ নয়। | AI-generated. Changes you just made on this page are not in it. Not a medical diagnosis or advice. |  |
| `reading.text` | কাগজ থেকে পড়া তথ্য | Information read from the paper |  |
| `reading.left` | {n}টি জায়গা অস্পষ্ট | Unclear places: {n} |  |
| `reading.medicines` | ওষুধ ({n}টি) | Medicines ({n}) |  |
| `reading.unclear` | অস্পষ্ট জায়গা | Unclear places |  |
| `reading.unread` | পড়া যায়নি: {n}টি লেখা | Could not be read: {n} |  |
| `reading.unreadHint` | এগুলো আপনার লেখায় বা ইতিহাসে যাবে না। দরকারি কিছু থাকলে লেখায় এনে ঠিক করে নিন। | These are not in your text and will not go into the history. If one matters, take it into the text and correct it. |  |
| `reading.unreadAdd` | লেখায় আনুন | Take into the text |  |
| `reading.notes` | অন্যান্য তথ্য | Additional Notes |  |
| `reading.near.ask` | কাছাকাছি নাম দেখুন | See names like this |  |
| `reading.near.title` | কাগজের নামটি কি এগুলোর একটি? | Is the name on the paper one of these? |  |
| `reading.near.hint` | নাম কাছাকাছি হলেও ওষুধ আলাদা হতে পারে। কাগজ বা ওষুধের প্যাকেটের সাথে হুবহু মিললে তবেই বাছুন। নিশ্চিত না হলে ডাক্তার বা ফার্মেসিতে জিজ্ঞেস করুন। | Names that look alike can be different medicines. Choose one only if it matches the paper or the packet exactly. If you are not sure, ask your doctor or a pharmacy. |  |
| `reading.near.none` | সরকারি তালিকা থেকে মেলানো গেল না। ওষুধের প্যাকেট দেখে উপরের লেখায় নামটি ঠিক করুন, বা ডাক্তার কিংবা ফার্মেসিতে জিজ্ঞেস করুন। | No match from the national list. Correct the name in the text above from the medicine's packet, or ask your doctor or a pharmacy. |  |
| `reading.near.no` | কোনোটিই না | None of these |  |
| `reading.near.form` | কাগজে লেখা ধরনের সাথে মেলে না | Not the form written on the paper |  |
| `reading.near.strength` | কাগজে লেখা শক্তির সাথে মেলে না | Not the strength written on the paper |  |
| `reading.cat.date` | তারিখ | Date |  |
| `reading.notApproval` | নিশ্চিত করা মানে আপনি মিলিয়ে দেখেছেন যে কাগজের লেখা ঠিকভাবে পড়া হয়েছে। এটি ডাক্তারের অনুমোদন নয়। | Confirming means you checked that the paper was read correctly. It is not a doctor's approval. |  |
| `reading.v.tools` | ছবি দেখার নিয়ন্ত্রণ | Photo controls |  |
| `reading.v.page` | পাতা {n}/{total} | Page {n} of {total} |  |
| `reading.v.prev` | আগের পাতা | Previous page |  |
| `reading.v.next` | পরের পাতা | Next page |  |
| `reading.v.zoomIn` | ছবি বড় করুন | Zoom in |  |
| `reading.v.zoomOut` | ছবি ছোট করুন | Zoom out |  |
| `reading.v.rotate` | ছবি ঘোরান | Rotate the photo |  |
| `reading.v.show` | ছবি দেখান | Show the photo |  |
| `reading.v.hide` | ছবি লুকান | Hide the photo |  |
| `reading.v.highlight` | চিহ্নিত পাতা: {name} | Marked page: {name} |  |
| `reading.off` | আমাদের server হাতের লেখা সব সময় পড়তে পারে না। আপনি অনুমতি দিলে বাইরের একটি AI-ও ছবিটি পড়বে। | Our own server can't always read handwriting. If you allow it, an outside AI also reads the photo. |  |
| `reading.offLink` | চালু করতে যান | Go to the consent page |  |
| `reading.failed` | বাইরের AI এই কাগজটি পড়তে পারেনি। আরও স্পষ্ট ছবি তুলে দেখুন, অথবা নিজে লিখুন। | The outside AI couldn't read this paper. Try a clearer photo, or type it yourself. |  |
| `reading.again` | আবার পড়ান | Reprocess |  |
| `reading.unavailable` | বাইরের AI দিয়ে পড়ানো এখন চালু নেই। আরও স্পষ্ট ছবি তুলে দেখুন, অথবা নিজে লিখুন। | Reading with an outside AI isn't set up now. Try a clearer photo, or type it yourself. |  |
| `reading.verifiedTitle` | আপনার মিলিয়ে দেখা তথ্য | What you checked |  |
| `reading.verifiedNote` | আপনি এই তথ্যগুলো কাগজের সাথে মিলিয়ে দেখেছেন। এটি ডাক্তারের অনুমোদন নয়। | You checked these items against the paper. This is not a doctor's approval. |  |
| `reading.manyDates` | {n}টি তারিখ আছে। কাগজটি যেদিন লেখা হয়েছে শুধু সেই “তারিখ:” লাইনটি রাখুন, বাকিগুলো মুছুন। | There are {n} dates. Keep only the “Date:” line with the day the paper was written, and delete the others. |  |
| `reading.noDate` | কাগজের তারিখ পাওয়া যায়নি। তারিখ ছাড়া ইতিহাসে রাখা যায় না। | No date was found. The paper can't go into the history without its date. |  |
| `reading.by.own` | আমাদের নিজের সার্ভার কাগজটি পড়েছে। ছবি বাইরে কোথাও পাঠানো হয়নি। | Our own server read the paper. The photo was not sent anywhere else. |  |
| `reading.by.cloud` | বাইরের একটি AI কাগজটি পড়েছে। | An outside AI read the paper. |  |
| `reading.by.agree` | দুই পাঠক আলাদাভাবে কাগজটি পড়েছে। ওষুধের লেখায় অমিল পাওয়া যায়নি। তবু মিলিয়ে দেখুন: দুই পাঠক একই ভুল করতে পারে। | Two readers read the paper separately and found no difference in the medicines. Still check: both can make the same mistake. |  |
| `reading.by.differ` | দুই পাঠক আলাদাভাবে কাগজটি পড়েছে। ওষুধের লেখায় {n}টি অমিল আছে। কাগজ দেখে ঠিকটি বেছে নিন। | Two readers read the paper separately. They differ in {n} places in the medicines. Look at the paper and pick the right one. |  |
| `reading.by.failed` | দ্বিতীয় পাঠক (বাইরের AI) পড়তে পারেনি: {why}। নিচের পড়াটি শুধু আমাদের নিজের সার্ভারের। | The second reader (an outside AI) could not read it: {why}. What you see is only our own server's reading. |  |
| `reading.why.limit` | এখনকার মতো তার সীমা শেষ | its limit is used up for now |  |
| `reading.why.refused` | সেবাটি আমাদের অনুরোধ নেয়নি | the service refused our request |  |
| `reading.why.slow` | সময়মতো উত্তর আসেনি | it did not answer in time |  |
| `reading.why.other` | ব্যবহার করার মতো উত্তর আসেনি | it gave no usable answer |  |
| `reading.lines` | কাগজ থেকে পড়া হুবহু লেখা ({n} লাইন) | The text as read from the paper ({n} lines) |  |
| `reading.linesNote` | শতাংশটি শুধু অক্ষর চেনার নিশ্চয়তা। তথ্যটি ঠিক কি না, তা এতে বোঝা যায় না। | The percentage is only how sure the reader is of the letters. It does not say whether the information is right. |  |
| `reading.linesSure` | অক্ষর চেনার নিশ্চয়তা {n}% | {n}% sure of the letters |  |
| `reading.linesUnknown` | নিশ্চয়তা জানা নেই | certainty not known |  |
| `reading.credit` | লেখা পড়ার মডেল: | Text read with: |  |

## f

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `f.prescription_date` | প্রেসক্রিপশনের তারিখ | Prescription date |  |
| `f.prescriber_name` | ডাক্তারের নাম | Doctor's name |  |
| `f.prescriber_registration` | ডাক্তারের নিবন্ধন নম্বর | Doctor's registration number |  |
| `f.facility_name` | হাসপাতাল বা ক্লিনিক | Hospital or clinic |  |
| `f.diagnosis_text` | রোগনির্ণয় (যেমন লেখা আছে) | Diagnosis (as written) |  |
| `f.advice_text` | পরামর্শ | Advice |  |
| `f.follow_up_date` | আবার দেখানোর তারিখ | Follow-up date |  |
| `f.allergy_text` | অ্যালার্জি (যেমন লেখা আছে) | Allergy (as written) |  |
| `f.printed_patient_name` | নথিতে ছাপা রোগীর নাম | Patient name printed on the document |  |
| `f.report_date` | রিপোর্টের তারিখ | Report date |  |
| `f.lab_name` | ল্যাবের নাম | Lab name |  |
| `f.admission_date` | ভর্তির তারিখ | Admission date |  |
| `f.discharge_date` | ছাড়ার তারিখ | Discharge date |  |
| `f.name_as_written` | ওষুধের নাম (যেমন লেখা আছে) | Medicine name (as written) |  |
| `f.dose_label` | ডোজ | Dose |  |
| `f.strength` | শক্তি | Strength |  |
| `f.form` | ধরন | Form |  |
| `f.dose_instruction` | খাওয়ার নিয়ম | How to take it |  |
| `f.duration` | কত দিন | For how long |  |
| `f.test_name` | পরীক্ষার নাম | Test name |  |
| `f.result` | ফলাফল | Result |  |
| `f.unit` | একক | Unit |  |
| `f.reference_range` | স্বাভাবিক সীমা | Reference range |  |
| `f.dateHint` | দিন/মাস/বছর | day/month/year |  |
| `f.reading` | রিডিং | Reading |  |
| `f.severity` | কষ্ট | How bad |  |
| `f.since_text` | কবে থেকে | Since when |  |

## cloud

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cloud.title` | ক্লাউড AI দিয়ে ছবি পড়া | Read photos with cloud AI |  |
| `cloud.note` | চালু করলে, OCR যে নথির লেখা ঠিকমতো পড়তে পারেনি (যেমন হাতে লেখা বা বাংলা), শুধু সেই নথির ছবি একটি ক্লাউড AI সেবায় (Google Gemini, Cloudflare, Groq বা OpenRouter) পাঠানো হবে। পাঠানোর আগে ছবির লুকানো তথ্য (যেমন কোথায় তোলা) মুছে ফেলা হয়, আর নাম বা ফোনের লাইন আলাদা করে চেনা গেলে ঢেকে দেওয়া হয়। তবু ছবিতে আপনার পরিচয় থেকে যেতে পারে। ফ্রি সেবায় সেই কোম্পানি পাঠানো তথ্য রাখতে বা নিজেদের সেবা উন্নত করতে ব্যবহার করতে পারে। AI যা পড়ে, আপনি মিলিয়ে নিশ্চিত না করা পর্যন্ত তা রেকর্ডে যায় না। যেকোনো সময় বন্ধ করতে পারেন। | When this is on, a document whose writing the OCR could not read well (handwriting or Bangla, for example) has its photos sent to a cloud AI service (Google Gemini, Cloudflare, Groq or OpenRouter). Before sending, hidden details in the photo (such as where it was taken) are removed, and a line with only your name or number is covered when the app can tell it apart. The photo can still show who you are. On a free service that company may keep what is sent or use it to improve its products. Nothing the AI reads goes into your record until you check and confirm it. You can turn this off at any time. |  |
| `cloud.off` | এই সার্ভারে ক্লাউড AI চালু নেই। আপনার ছবি বাইরের কোনো AI সেবায় পাঠানো হয় না। | Cloud AI is not set up on this server. Your photos are never sent to an outside AI service. |  |

## me

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `me.title` | আমার প্রোফাইল | My profile |  |
| `me.desc` | হেলথ আইডি ও আপনার তথ্য | Health ID and your details |  |
| `me.healthId` | হেলথ আইডি | Health ID |  |
| `me.language` | ভাষা | Language |  |
| `me.since` | অ্যাকাউন্ট খোলার তারিখ | Account opened |  |
| `me.readOnly` | হেলথ আইডি আর মোবাইল নম্বর এখান থেকে বদলানো যায় না। | The Health ID and the phone number cannot be changed here. |  |
| `me.edit` | তথ্য বদলান | Edit details |  |
| `me.save` | সংরক্ষণ করুন | Save |  |
| `me.cancel` | বাদ দিন | Cancel |  |
| `me.saved` | আপনার তথ্য সংরক্ষণ হয়েছে। | Saved your details. |  |

## records

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `records.title` | মেডিকেল রেকর্ড | Medical records |  |
| `records.desc` | আপনার তোলা সব নথি ও তাদের অবস্থা | Every document you uploaded and where it stands |  |
| `records.explain` | শুধু যাচাই হওয়া নথি টাইমলাইনে যায়। প্রতিটি নথির পাশে তার অবস্থা লেখা আছে। | Only verified documents reach the timeline. Each document shows its status. |  |

## account

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `account.title` | পাসওয়ার্ড ও মোবাইল নম্বর | Password and mobile number |  |
| `account.desc` | পাসওয়ার্ড বা মোবাইল নম্বর বদলান | Change your password or mobile number |  |
| `account.intro` | প্রতিটির জন্যই এখনকার পাসওয়ার্ড আবার দিতে হবে। | Each needs your current password again. |  |
| `account.password` | পাসওয়ার্ড বদলান | Change password |  |
| `account.current` | এখনকার পাসওয়ার্ড | Current password |  |
| `account.signsOut` | পাসওয়ার্ড বদলালে অন্য সব ডিভাইস থেকে লগআউট হবে; এই ডিভাইসে লগইন থাকবে। | Changing the password signs out every other device; this one stays signed in. |  |
| `account.savePassword` | নতুন পাসওয়ার্ড রাখুন | Save new password |  |
| `account.passwordDone` | পাসওয়ার্ড বদলানো হয়েছে। অন্য সব ডিভাইস থেকে লগআউট হয়েছে। | Password changed. Every other device was signed out. |  |
| `account.wrongCurrent` | এখনকার পাসওয়ার্ড ঠিক নয়। | The current password isn't right. |  |
| `account.phone` | মোবাইল নম্বর | Mobile number |  |
| `account.phoneNow` | এখনকার নম্বরের শেষ চার অঙ্ক: {tail} | Last four digits of the current number: {tail} |  |
| `account.newPhone` | নতুন মোবাইল নম্বর | New mobile number |  |
| `account.phoneHint` | এরপর এই নম্বর দিয়ে লগইন করবেন। নম্বরটি আরেকবার মিলিয়ে দেখুন। | You will sign in with this number. Check it once more. |  |
| `account.savePhone` | নতুন নম্বর রাখুন | Save new number |  |
| `account.phoneDone` | মোবাইল নম্বর বদলানো হয়েছে। এখন থেকে নতুন নম্বর দিয়ে লগইন করুন। | Mobile number changed. Sign in with the new number from now on. |  |

## del

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `del.title` | অ্যাকাউন্ট মুছে ফেলা | Delete my account |  |
| `del.intro` | আপনার অ্যাকাউন্ট আর সব তথ্য স্থায়ীভাবে মুছে ফেলতে পারেন। | You can delete your account and everything in it, for good. |  |
| `del.open` | কীভাবে মুছবেন দেখুন | See how it works |  |
| `del.now` | আজই যা হবে | What happens today |  |
| `del.nowBody` | আপনার তথ্য দেখার সব অনুমতি শেষ হবে, পরিবারের যত্নকারীরও। অপেক্ষায় থাকা অ্যাপয়েন্টমেন্ট বাতিল হবে, ওষুধের রিমাইন্ডার থামবে, আর অন্য সব ডিভাইস থেকে লগআউট হবে। | Everyone's permission to see your record ends, a family caregiver's too. Appointments you are waiting for are cancelled, medicine reminders stop, and every other device is signed out. |  |
| `del.after` | {days} দিন পর যা হবে | What happens after {days} days |  |
| `del.afterBody` | আপনার সব রেকর্ড, নথির ছবি আর অ্যাকাউন্ট স্থায়ীভাবে মুছে যাবে। তখন আর ফেরত আনা যাবে না। এর আগে যেকোনো দিন লগইন করে সিদ্ধান্ত বদলাতে পারবেন। | All your records, document photos and the account itself are deleted for good. They can't be brought back then. Until that day you can sign in and change your mind. |  |
| `del.kept` | শুধু একটি জিনিস থাকবে: কে কখন তথ্য দেখেছেন তার খাতা। সেখানে আপনার নাম বা নম্বর নেই, আছে শুধু একটি এলোমেলো চিহ্ন। | One thing stays: the log of who looked at a record and when. It has no name or number of yours, only a random mark. |  |
| `del.exportFirst` | আগে নিজের তথ্যের একটি ফাইল রেখে দিন: | Keep a file of your data first: |  |
| `del.sure` | বুঝেছি, {days} দিন পর আমার সব তথ্য মুছে যাবে | I understand that all my data is deleted after {days} days |  |
| `del.do` | মুছে ফেলার অনুরোধ করুন | Ask for deletion |  |
| `del.waiting` | আপনার অ্যাকাউন্ট {date} তারিখে মুছে যাবে | Your account will be deleted on {date} |  |
| `del.waitingBody` | মত বদলালে নিচের বোতাম চাপুন। তবে যেসব অনুমতি, অ্যাপয়েন্টমেন্ট আর রিমাইন্ডার থেমে গেছে, সেগুলো আবার নিজে চালু করতে হবে। | Changed your mind? Use the button below. The permissions, appointments and reminders that have stopped need to be set up again by you. |  |
| `del.cancel` | মুছবেন না, অ্যাকাউন্ট রাখুন | Don't delete, keep my account |  |

## triage

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `triage.title` | অসুস্থ বোধ করছেন? | Feeling unwell? |  |
| `triage.notice` | এটি নির্দেশনা, রোগনির্ণয় নয়। জরুরি মনে হলে এখনই ৯৯৯-এ ফোন করুন। | This is guidance, not a diagnosis. If it feels like an emergency, call 999 now. |  |
| `triage.describe` | আপনার সমস্যা লিখুন | Describe your problem |  |
| `triage.start` | শুরু করুন | Start |  |
| `triage.again` | আবার শুরু করুন | Start again |  |
| `triage.suggestion` | যেখানে দেখাতে পারেন | Where you could go |  |
| `triage.demo` | ডেমো: জরুরি পথ দেখতে লিখুন {flag} | Demo: to see the emergency route, type {flag} |  |
| `triage.unavailable` | লক্ষণ এখন যাচাই করা যায়নি। নিরাপদ থাকতে জরুরি পথ দেখানো হচ্ছে; দেরি না করে স্বাস্থ্যকর্মী বা ডাক্তারের কাছে যান। | The symptoms could not be checked just now. To be safe, the emergency route is shown; see a health worker or doctor without delay. |  |

## pc

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `pc.title` | প্রাথমিক স্বাস্থ্যসেবা | Primary health care |  |
| `pc.desc` | লক্ষণ যাচাই, ভাইটালস, রিমাইন্ডার ও জরুরি কার্ড এক জায়গায় | Symptom check, vitals, reminders and the emergency card in one place |  |
| `pc.intro` | প্রতিদিনের স্বাস্থ্যের যত্ন এক জায়গায়। এটি নির্দেশনা, রোগনির্ণয় নয়। | Everyday care for your health, in one place. This is guidance, not a diagnosis. |  |
| `pc.clinic.title` | কমিউনিটি ক্লিনিকে | At a community clinic |  |
| `pc.clinic` | স্বাস্থ্যকর্মী আপনার Health ID নেবেন, আর আপনার অ্যাপে আসা কোডটি আপনি তাঁকে বলবেন। তখন অল্প সময়ের জন্য তিনি আপনার রক্তচাপ বা শর্করা লিখতে, আপনার সাথে লক্ষণ যাচাই করতে আর কাগজ তুলে দিতে পারবেন। আপনার আগের রেকর্ড তিনি দেখতে পারবেন না, আর প্রতিটি কাজ আপনার access history-তে থাকবে। | The health worker takes your Health ID, and you tell them the code shown in your app. For a short time they can then record your blood pressure or glucose, check your symptoms with you and upload your papers. They cannot see your earlier records, and every step shows in your access history. |  |

## med

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `med.title` | ওষুধ চিনুন | Know your medicine |  |
| `med.desc` | ওষুধের উপাদান ও সাধারণ ব্যবহার জানুন | See what a medicine contains and what it is generally used for |  |
| `med.warning` | এটি সাধারণ তথ্য, পরামর্শ নয়। ডাক্তারকে না জিজ্ঞেস করে কোনো ওষুধ শুরু, বন্ধ বা বদল করবেন না। মাত্রার জন্য আপনার প্রেসক্রিপশন দেখুন। | This is general information, not advice. Do not start, stop or change a medicine without asking your doctor. For the dose, see your prescription. |  |
| `med.label` | ওষুধের নাম (ইংরেজিতে) | Medicine name (in English) |  |
| `med.hint` | প্যাকেটে যেভাবে ইংরেজিতে লেখা আছে, সেভাবে লিখুন। কমপক্ষে ৩টি অক্ষর। | Write it as printed in English on the pack. At least 3 letters. |  |
| `med.search` | খুঁজুন | Search |  |
| `med.results` | মিলে যাওয়া ওষুধ | Matching medicines |  |
| `med.pick` | নাম, শক্তি ও ধরন আপনার প্যাকেটের সঙ্গে মিলিয়ে নিন। কাছাকাছি নামের ওষুধ আলাদা হতে পারে। | Check the name, strength and form against your pack. Medicines with similar names can be different. |  |
| `med.none` | এই নামে নিবন্ধিত কোনো ওষুধ পাওয়া যায়নি। প্যাকেট দেখে ইংরেজি বানানটি মিলিয়ে নিন। | No registered medicine was found with this name. Check the English spelling on the pack. |  |
| `med.more` | আরও ওষুধ মিলেছে। পুরো নামটি লিখলে তালিকা ছোট হবে। | More medicines match. Write the full name for a shorter list. |  |
| `med.ingredient` | উপাদান | Contains |  |
| `med.company` | কোম্পানি | Company |  |
| `med.use` | কেন ব্যবহার হয় | What it is used for |  |
| `med.same` | একই উপাদানের আরও ওষুধ | More medicines with this ingredient |  |
| `med.english` | বর্ণনাটি ইংরেজিতে; মূল উৎসে বাংলা নেই। | The description is in English; the source has no Bangla. |  |
| `med.alsoCalled` | উৎসে নাম: {name} | Name at the source: {name} |  |
| `med.noInfo` | এই উপাদানের বর্ণনা উৎসে পাওয়া যায়নি। ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞেস করুন। | The source has no description for this ingredient. Ask your doctor or pharmacist. |  |
| `med.read` | MedlinePlus-এ বিস্তারিত পড়ুন (ইংরেজি) | Read more on MedlinePlus (English) |  |
| `med.source` | ওষুধের তালিকা: ঔষধ প্রশাসন অধিদপ্তর (DGDA), DGHS-এর সার্ভার থেকে। বর্ণনা: MedlinePlus, National Library of Medicine। অ্যান্টিবায়োটিক চিহ্ন: RxNorm ও WHO-এর ATC শ্রেণি; চিহ্ন না থাকলেও ওষুধটি অ্যান্টিবায়োটিক হতে পারে। এসব প্রতিষ্ঠান SwasthyoID অনুমোদন করেনি। | Medicine list: Directorate General of Drug Administration (DGDA), from the DGHS server. Descriptions: MedlinePlus, National Library of Medicine. Antibiotic mark: RxNorm and WHO's ATC classes; a medicine without the mark may still be an antibiotic. None of them endorses SwasthyoID. |  |
| `med.what` | এই ওষুধটি কী? | What is this medicine? |  |
| `med.brands` | একই উপাদান ও মাত্রার অন্য ব্র্যান্ড | Other brands with the same content |  |
| `med.brands.ask` | এগুলোতে একই উপাদান, মাত্রা ও ধরন নিবন্ধিত আছে। ব্র্যান্ড বদলানোর আগে ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞেস করুন। | These are registered with the same ingredient, strength and form. Ask your doctor or pharmacist before you change brand. |  |
| `med.brands.none` | একই উপাদান, মাত্রা ও ধরনের অন্য কোনো ব্র্যান্ড এই তালিকায় পাওয়া যায়নি। | No other brand with the same ingredient, strength and form was found in this list. |  |
| `med.brands.more` | সব ব্র্যান্ড এখানে দেখানো হয়নি। | Not every brand is shown here. |  |
| `med.antibiotic` | এটি অ্যান্টিবায়োটিক। | This is an antibiotic. |  |
| `med.antibiotic.what` | নিবন্ধিত ডাক্তারের প্রেসক্রিপশন ছাড়া অ্যান্টিবায়োটিক খাবেন না। | Do not take antibiotics without a registered doctor's prescription. |  |

## lt

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `lt.title` | ল্যাব টেস্ট চিনুন | Know your lab test |  |
| `lt.desc` | রিপোর্টের পরীক্ষাটি কী ও কেন করা হয়, জানুন | See what a test on your report is and why it is done |  |
| `lt.warning` | এটি সাধারণ তথ্য। আপনার ফল ভালো না খারাপ, তা এখানে বলা হয় না; ফলের মানে ডাক্তারের কাছে জেনে নিন। | This is general information. It does not say whether your result is good or bad; ask your doctor what a result means. |  |
| `lt.label` | পরীক্ষার নাম লিখুন | Name of the test |  |
| `lt.what` | এই পরীক্ষাটি কী? | What is this test? |  |
| `lt.none` | এই নামে কোনো পরীক্ষা তালিকায় নেই। রিপোর্টের ইংরেজি নামটি বা তার একটি অংশ লিখে দেখুন। | No test with this name is in the list. Try the English name on the report, or a part of it. |  |
| `lt.noInfo` | এই পরীক্ষার বর্ণনা উৎসে পাওয়া যায়নি। ডাক্তারকে জিজ্ঞেস করুন। | The source has no description for this test. Ask your doctor. |  |
| `lt.source` | বর্ণনা: MedlinePlus, National Library of Medicine। পরীক্ষার কোড: LOINC, © Regenstrief Institute, Inc. (loinc.org/license)। | Descriptions: MedlinePlus, National Library of Medicine. Test codes: LOINC, © Regenstrief Institute, Inc. (loinc.org/license). |  |

## vf

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `vf.vitals` | ভাইটালস লিখুন | Record vitals |  |
| `vf.vitalsIntro` | রোগীর সামনে আপনি যা মেপেছেন তা লিখুন। এটি "স্বাস্থ্যকর্মী মেপেছেন" হিসেবে জমা হবে, যাচাই করা রেকর্ড হিসেবে নয়। রোগীর আগের রিডিং আপনি দেখতে পারবেন না। | Record what you measured with the patient present. It is saved as "measured by a health worker", not as a verified record. You cannot see the patient's earlier readings. |  |
| `vf.triage` | লক্ষণ যাচাই | Symptom check |  |
| `vf.triageIntro` | রোগীর সাথে বসে প্রশ্নগুলো পড়ে শোনান, উত্তর রোগীর কাছ থেকে নিন। | Sit with the patient, read the questions out and take the answers from the patient. |  |
| `vf.title` | রোগীর উপস্থিতিতে কাজ শুরু | Start with the patient present |  |
| `vf.intro` | রোগী সামনে আছেন এবং রাজি আছেন, তা নিশ্চিত হতে রোগীর নিজের অ্যাপে একটি কোড আসবে। রোগী কোডটি আপনাকে বলবেন। কোড ছাড়া কোনো নথি খোলা যায় না। | A code shows in the patient's own app, to show the patient is here and agrees. The patient reads it out to you. Without the code, no document opens. |  |
| `vf.sendCode` | রোগীর অ্যাপে কোড দেখান | Show a code in the patient's app |  |
| `vf.codeNote` | রোগীর অ্যাপের সম্মতি পাতায় একটি এককালীন কোড এসেছে। রোগীকে নিজের অ্যাপ খুলে কোডটি পড়ে শোনাতে বলুন। রোগী রাজি না থাকলে এখানেই থামুন। | A one-time code is on the Consent page of the patient's app. Ask the patient to open their app and read it out. If the patient doesn't agree, stop here. |  |
| `vf.confirm` | কোড দিয়ে শুরু করুন | Start with the code |  |
| `vf.session` | চলমান সেশন | Current session |  |
| `vf.present` | রোগীর কোড দিয়ে শুরু | Started with the patient's code |  |
| `vf.left` | সেশন শেষ হতে বাকি {time} | Session ends in {time} |  |
| `vf.ended` | সেশন শেষ। আবার কাজ করতে রোগীর নতুন কোড লাগবে। | The session has ended. A new code from the patient is needed. |  |
| `vf.end` | সেশন শেষ করুন | End session |  |
| `vf.start` | নতুন সেশন শুরু করুন | Start a new session |  |
| `vf.noSession` | আগে রোগীর কোড দিয়ে একটি সেশন শুরু করুন। | First start a session with the patient's code. |  |
| `vf.timePending` | সেশনের সময়সীমা এখনো চূড়ান্ত নয় (রিভিউয়ার-অনুমোদন বাকি)। | The session time limit isn't final yet (REVIEWER-PENDING). |  |
| `vf.toCheck` | যাচাই বাকি নথি | Documents to check |  |
| `vf.notVerified` | আপনার অ্যাকাউন্ট এখনো অনুমোদিত হয়নি। অনুমোদনের আগে রোগীর সেশন শুরু করা যাবে না। | Your account isn't approved yet. You can't start a patient session until it is. |  |

## firstAid

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `firstAid.title` | প্রাথমিক চিকিৎসা | First aid |  |
| `firstAid.none` | এই কার্ডগুলো এখনো চিকিৎসকের অনুমোদন পায়নি, তাই দেখানো হচ্ছে না। | These cards have not been approved by a clinician yet, so they are not shown. |  |

## rem

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `rem.title` | রিমাইন্ডার | Reminders |  |
| `rem.intro` | প্রেসক্রিপশনে যা লেখা আছে বা আপনি নিজে যা লেখেন, রিমাইন্ডার শুধু তা-ই মনে করায়, কোনো ডোজের পরামর্শ দেয় না। আপনি চালু না করলে কোনো রিমাইন্ডার চলে না। | Reminders only repeat what the prescription says or what you write yourself, and never suggest a dose. Nothing runs until you switch it on. |  |
| `rem.notSent` | সময় হলে অ্যাপের বিজ্ঞপ্তি পাতায় লেখা আসে। অ্যাপ বন্ধ থাকলেও মনে করাতে "ফোনে মনে করানো" চালু করুন, অথবা সময়গুলো ফোনের ক্যালেন্ডারে যোগ করুন। | At the time you pick, a notice appears in the app's inbox. To be reminded when the app is closed, turn on “Reminders on your phone”, or add the times to your phone's calendar. |  |
| `rem.now` | এখনকার রিমাইন্ডার | Reminders for now |  |
| `rem.nowHint` | খেয়ে থাকলে "খেয়েছি" চাপুন। কোনো ডোজ বাদ গেলে কী করবেন, তা ডাক্তার বা ফার্মাসিস্টের কাছে জেনে নিন। | If you took it, press “Taken”. If you missed a dose, ask your doctor or pharmacist what to do. |  |
| `rem.nowGone` | এই রিমাইন্ডার এখন চালু নেই। | This reminder is not running now. |  |
| `rem.pickTime` | কয়টায় মনে করাব? ডাক্তার যেভাবে বলেছেন, সেভাবে সময় দিন | What time should we remind you? Follow what your doctor told you |  |
| `rem.addTime` | সময় যোগ করুন | Add time |  |
| `rem.removeTime` | {time} বাদ দিন | Remove {time} |  |
| `rem.event` | SwasthyoID রিমাইন্ডার | SwasthyoID reminder |  |
| `rem.calHint` | ফাইলটি খুললে প্রতিদিন এই সময়ে ফোন মনে করাবে। এতে ওষুধ বা কাজের নাম থাকে না। সময় বদলালে বা দরকার শেষ হলে ক্যালেন্ডার থেকে নিজে মুছে দিন। | Open the file and your phone will remind you at these times every day. It doesn't name the medicine or task. If you change the times or no longer need it, delete it from your calendar yourself. |  |
| `rem.proposed` | প্রস্তাবিত (আপনার সম্মতি দরকার) | Suggested (needs your OK) |  |
| `rem.active` | চালু | On |  |
| `rem.paused` | বিরতিতে | Paused |  |
| `rem.none` | এখানে কিছু নেই। | Nothing here. |  |
| `rem.kind.medicine` | ওষুধ | Medicine |  |
| `rem.kind.follow_up` | ফলো-আপ | Follow-up |  |
| `rem.kind.test` | পরীক্ষা | Test |  |
| `rem.kind.task` | অন্য কাজ | Something else |  |
| `rem.own.add` | নিজে রিমাইন্ডার যোগ করুন | Add a reminder yourself |  |
| `rem.own.kind` | কীসের রিমাইন্ডার | What is it for |  |
| `rem.own.kindMissing` | ওষুধ না অন্য কাজ, বেছে নিন। | Choose medicine or something else. |  |
| `rem.own.text` | কী মনে করাব, লিখুন | What should we remind you of |  |
| `rem.own.textHint` | যেমন ওষুধের নাম, বা প্রেশার মাপা। যা লিখবেন, হুবহু তা-ই দেখাব। | For example a medicine's name, or measuring blood pressure. We show exactly what you write. |  |
| `rem.own.textMissing` | কী মনে করাব, লিখুন। | Write what to remind you of. |  |
| `rem.own.time` | কয়টায় মনে করাব | At what time |  |
| `rem.own.timeHint` | প্রতিদিন এই সময়ে মনে করাবে। চালু করার পর আরও সময় যোগ করা যাবে। | It comes every day at this time. You can add more times once it is on. |  |
| `rem.own.timeMissing` | একটি সময় দিন। | Give a time. |  |
| `rem.own.unchecked` | এই ওষুধ এলার্জি বা আপনার অন্য ওষুধের সাথে মিলিয়ে দেখা হয় না, আর ডাক্তার এখান থেকে এটি দেখতে পান না। ডাক্তারকে জানাতে চাইলে এখানেও লিখে রাখুন: | This medicine is not compared with your allergies or your other medicines, and a doctor cannot see it here. To let the doctor know, write it here too: |  |
| `rem.own.label` | আপনার নিজের লেখা, কাগজে যাচাই করা নয় | Written by you, not checked against a paper |  |
| `rem.own.saved` | রিমাইন্ডার চালু হয়েছে। | The reminder is on. |  |
| `rem.done` | করেছি | Done |  |
| `rem.times` | সময়: {times} | Times: {times} |  |
| `rem.source` | যেখান থেকে এসেছে তা দেখুন | View where it came from |  |
| `rem.confirm` | চালু করুন | Switch on |  |
| `rem.dismiss` | বাদ দিন | Dismiss |  |
| `rem.pause` | বিরতি দিন | Pause |  |
| `rem.resume` | আবার চালু করুন | Resume |  |
| `rem.stop` | পুরোপুরি বন্ধ করুন | Stop for good |  |
| `rem.stopAsk` | এই রিমাইন্ডার পুরোপুরি বন্ধ করবেন? আবার চালু করা যাবে না। | Stop this reminder for good? It can't be switched back on. |  |
| `rem.stopYes` | হ্যাঁ, বন্ধ করুন | Yes, stop it |  |
| `rem.taken` | খেয়েছি | Taken |  |
| `rem.skipped` | বাদ পড়েছে | Skipped |  |
| `rem.snoozed` | পরে মনে করান | Remind me later |  |
| `rem.last` | শেষ: {action}, {when} | Last: {action}, {when} |  |

## ph

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `ph.title` | ফোনে মনে করানো | Reminders on your phone |  |
| `ph.intro` | ওষুধের বা নিজের লেখা কাজের সময় হলে, অ্যাপ বন্ধ থাকলেও, এই ফোনের পর্দায় ছোট একটি বিজ্ঞপ্তি আসবে। সময়গুলো আপনি নিজে ঠিক করেন। | When it is time for your medicine or for something you wrote down, a short notification comes up on this device, even when the app is closed. You choose the times yourself. |  |
| `ph.limits` | সব সময় সময়মতো আসবেই, এমন নিশ্চয়তা নেই: ইন্টারনেট না থাকলে বা ফোন ব্যাটারি বাঁচালে দেরি হতে পারে, না-ও আসতে পারে। জরুরি ওষুধের জন্য শুধু এর ওপর ভরসা করবেন না, অ্যালার্মও রাখুন। | It cannot be guaranteed to come, or to come on time: without internet, or when the phone saves its battery, it can be late or missing. For a critical medicine, never rely on this alone. Set an alarm too. |  |
| `ph.here` | এই ফোন | This device |  |
| `ph.off` | এই সার্ভারে ফোনে মনে করানো এখনো চালু হয়নি। | This server doesn't send reminders to phones yet. |  |
| `ph.on` | এই ফোনে চালু আছে। | It is on for this device. |  |
| `ph.turnOn` | এই ফোনে চালু করুন | Turn on for this device |  |
| `ph.turnOff` | এই ফোনে বন্ধ করুন | Turn off for this device |  |
| `ph.test` | একটি পরীক্ষার বিজ্ঞপ্তি পাঠান | Send a test notification |  |
| `ph.test.sent` | পাঠানো হয়েছে। কয়েক সেকেন্ডের মধ্যে ফোনের পর্দায় আসার কথা। না এলে ফোনের সেটিংসে ব্রাউজারের বিজ্ঞপ্তি চালু আছে কি না দেখুন। | Sent. It should come up within a few seconds. If it doesn't, check in your phone's settings that the browser may show notifications. |  |
| `ph.test.failed` | পাঠানো যায়নি। একটু পরে আবার চেষ্টা করুন। | It could not be sent. Try again in a little while. |  |
| `ph.test.gone` | এই ফোনের ঠিকানা আর কাজ করছে না। আবার চালু করুন। | This device's address no longer works. Turn it on again. |  |
| `ph.state.default` | চালু করলে ফোন জানতে চাইবে, এই অ্যাপ বিজ্ঞপ্তি দেখাতে পারে কি না। "অনুমতি দিন" (Allow) চাপুন। পর্দায় শুধু লেখা থাকবে যে ওষুধের সময় হয়েছে, ওষুধের নাম থাকবে না। | When you turn it on, your phone asks whether this app may show notifications. Press “Allow”. The screen then says only that it is time for your medicine, not which one. |  |
| `ph.state.granted` | এই ফোনের অনুমতি দেওয়া আছে, কিন্তু আপনার রিমাইন্ডার এখানে চালু নেই। | This device allows notifications, but your reminders are not turned on here. |  |
| `ph.state.denied` | এই ফোনে অ্যাপটির বিজ্ঞপ্তি বন্ধ করা আছে। চালু করতে: | Notifications from this app are blocked on this device. To allow them: |  |
| `ph.state.unsupported` | এই ব্রাউজার বিজ্ঞপ্তি দেখাতে পারে না। Chrome বা Edge-এ অ্যাপটি খুলে দেখুন। | This browser can't show notifications. Try opening the app in Chrome or Edge. |  |
| `ph.state.install` | iPhone বা iPad-এ আগে অ্যাপটি হোম স্ক্রিনে রাখতে হয় (iOS ১৬.৪ বা নতুন): | On an iPhone or iPad, first put the app on your Home Screen (iOS 16.4 or later): |  |
| `ph.install.1` | Safari-তে এই পাতা খুলে নিচের শেয়ার বোতাম (তীর দেওয়া চারকোনা) চাপুন। | Open this page in Safari and press the Share button (a square with an arrow). |  |
| `ph.install.2` | "Add to Home Screen" বেছে নিয়ে "Add" চাপুন। | Choose “Add to Home Screen”, then “Add”. |  |
| `ph.install.3` | হোম স্ক্রিনের নতুন আইকন থেকে অ্যাপটি খুলে লগইন করুন। | Open the app from its new icon and sign in. |  |
| `ph.install.4` | রিমাইন্ডার পাতা থেকে এখানে ফিরে এসে চালু করুন। | Come back here from the reminders page and turn it on. |  |
| `ph.denied.1` | ঠিকানার পাশের তালা বা সেটিংস চিহ্নটি চাপুন। | Press the lock or settings sign beside the address. |  |
| `ph.denied.2` | "বিজ্ঞপ্তি" (Notifications) খুঁজে "অনুমতি দিন" (Allow) করুন। | Find “Notifications” and choose “Allow”. |  |
| `ph.denied.3` | এখানে ফিরে "আবার দেখুন" চাপুন। | Come back here and press “Check again”. |  |
| `ph.checkAgain` | আবার দেখুন | Check again |  |
| `ph.fallback` | এটি চালু না করলেও সময় হলে বিজ্ঞপ্তি পাতায় লেখা আসে, আর সময়গুলো ফোনের ক্যালেন্ডারে যোগ করা যায়: | Without it, a notice still appears in the inbox at each time, and you can add the times to your phone's calendar: |  |
| `ph.what` | কী দেখাবে | What it shows |  |
| `ph.master` | ফোনে ওষুধের সময় মনে করাও | Remind me of my medicines on my phone |  |
| `ph.names` | পর্দায় ওষুধ বা কাজের নাম দেখাও | Show the name of the medicine or task on the screen |  |
| `ph.namesWarn` | ফোন তালাবন্ধ থাকলেও পাশের যে কেউ নাম পড়তে পারবে, আর নাম দেখে রোগ আন্দাজ করা যায়। | Anyone near your phone can read the name even while it is locked, and a name can tell what illness you have. |  |
| `ph.quiet` | নীরব সময় | Quiet hours |  |
| `ph.quietIntro` | এই সময়ের মধ্যে ফোনে কিছু আসবে না। বিজ্ঞপ্তি পাতায় লেখা তখনও আসবে। | Nothing comes to your phone between these times. The notice in the inbox still appears. |  |
| `ph.quietFrom` | শুরু | From |  |
| `ph.quietTo` | শেষ | To |  |
| `ph.quietSame` | শুরু আর শেষ একই সময় হতে পারে না। | The start and the end can't be the same time. |  |
| `ph.quietOff` | নীরব সময় বাদ দিন | Remove quiet hours |  |
| `ph.quietSaved` | নীরব সময় জমা হয়েছে। | Quiet hours saved. |  |
| `ph.muteAsk` | ওষুধের সময়ও নীরব থাকবে? | Keep quiet at medicine times too? |  |
| `ph.muteBody` | আপনার এই ওষুধের সময়গুলো নীরব সময়ের মধ্যে পড়ে: {times}। তখন ফোন মনে করাবে না। | These medicine times fall in the quiet hours: {times}. Your phone won't remind you then. |  |
| `ph.muteYes` | হ্যাঁ, নীরব থাকুক | Yes, keep quiet |  |
| `ph.meds` | কোন কোন রিমাইন্ডার | Which reminders |  |
| `ph.medsNone` | কোনো রিমাইন্ডার চালু নেই। আগে চালু করে সময় দিন: | No reminder is running. First switch one on and give it a time: |  |
| `ph.noTimes` | এখনো কোনো সময় দেওয়া হয়নি, তাই কিছু আসবে না। | No time is set yet, so nothing will come. |  |
| `ph.muted` | নীরব সময়ের মধ্যে পড়ে, তাই ফোনে আসবে না: {times} | In the quiet hours, so not sent to your phone: {times} |  |
| `ph.devices` | কোন কোন ফোন ও কম্পিউটারে | On which devices |  |
| `ph.unknown` | অচেনা ডিভাইস | Unknown device |  |
| `ph.this` | এটি | this one |  |
| `ph.since` | {day} থেকে | Since {day} |  |
| `ph.last.none` | এখনো কিছু পাঠানো হয়নি | nothing sent yet |  |
| `ph.last.sent` | শেষবার পাঠানো হয়েছে {at} | last sent {at} |  |
| `ph.last.failed` | শেষবার পাঠানো যায়নি, {at} | the last one could not be sent, {at} |  |
| `ph.last.late` | শেষবার দেরি হয়ে যাওয়ায় বাদ দেওয়া হয়েছে, {at} | the last one was too late and was dropped, {at} |  |
| `ph.remove` | বাদ দিন | Remove |  |
| `ph.removeOne` | {device} বাদ দিন | Remove {device} |  |
| `ph.removeAsk` | এই ডিভাইসে আর মনে করাবে না। বাদ দেবেন? | No more reminders on this device. Remove it? |  |
| `ph.family` | পরিবারের যাঁদের রেকর্ড রাখেন, তাঁদের রিমাইন্ডারও এই ফোনে আসে। | Reminders for the family members whose records you keep also come to this phone. |  |

## push

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `alarm.intro` | ওষুধের বা নিজের লেখা কাজের সময় হলে এই ফোন অ্যালার্মের মতো এক মিনিট পর্যন্ত বাজবে। ইন্টারনেট না থাকলেও, অ্যাপ বন্ধ থাকলেও বাজবে। সময়গুলো আপনি নিজে ঠিক করেন। | When it is time for your medicine or for something you wrote down, this phone rings like an alarm for up to a minute. It rings without internet and when the app is closed. You choose the times yourself. |  |
| `alarm.limits` | বাজবেই, এমন নিশ্চয়তা নেই। ফোন বন্ধ থাকলে বা অ্যালার্মের আওয়াজ কমানো থাকলে শোনা যাবে না। কিছু ফোন ব্যাটারি বাঁচাতে অ্যালার্ম আটকে দেয়। অন্য ফোন বা কম্পিউটার থেকে সময় বদলালে এই ফোনে অ্যাপটি একবার খুলুন। জরুরি ওষুধের জন্য শুধু এটির ওপর ভরসা করবেন না। | It cannot be guaranteed to ring. You won't hear it when the phone is off or its alarm volume is down, and some phones hold alarms back to save battery. If you change a time on another phone or computer, open the app once on this phone. For a critical medicine, never rely on this alone. |  |
| `alarm.family` | এখানে শুধু আপনার নিজের রিমাইন্ডার বাজে, পরিবারের অন্য কারও নয়। | Only your own reminders ring here, not those of a family member. |  |
| `alarm.ask` | চালু করলে ফোন জানতে চাইবে, এই অ্যাপ বিজ্ঞপ্তি দেখাতে পারে কি না। "অনুমতি দিন" (Allow) চাপুন। | When you turn it on, your phone asks whether this app may show notifications. Press “Allow”. |  |
| `alarm.off` | এই ফোনে অ্যালার্ম চালু নেই। | The alarm is not turned on for this phone. |  |
| `alarm.turnOn` | অ্যালার্ম চালু করুন | Turn on the alarm |  |
| `alarm.turnOff` | অ্যালার্ম বন্ধ করুন | Turn off the alarm |  |
| `alarm.on` | অ্যালার্ম চালু আছে। দিনে {count} বার বাজবে। | The alarm is on. Times a day it rings: {count}. |  |
| `alarm.onNone` | অ্যালার্ম চালু আছে, কিন্তু এখন বাজার মতো কোনো সময় নেই। | The alarm is on, but there is no time for it to ring at yet. |  |
| `alarm.trial` | একবার বাজিয়ে দেখুন | Ring it once to try |  |
| `alarm.trialSaid` | ১০ সেকেন্ড পরে বাজবে। চাইলে এখন ফোন তালাবন্ধ করে দেখুন। | It rings in 10 seconds. You can lock your phone now to see how it looks. |  |
| `alarm.trialTitle` | পরীক্ষার অ্যালার্ম | Trial alarm |  |
| `alarm.trialBody` | সময় হলে এভাবেই বাজবে। | This is how it rings when it is time. |  |
| `alarm.denied` | ফোনের সেটিংসে এই অ্যাপের বিজ্ঞপ্তি বন্ধ আছে, তাই অ্যালার্ম বাজতে পারে না। | Notifications from this app are turned off in your phone's settings, so the alarm cannot ring. |  |
| `alarm.settings` | ফোনের সেটিংস খুলুন | Open the phone's settings |  |
| `push.sw.dose` | ওষুধের সময় হয়েছে | It is time for your medicine |  |
| `push.sw.open` | বিস্তারিত দেখতে অ্যাপ খুলুন। | Open the app to see more. |  |
| `push.sw.taken` | খেয়েছি | Taken |  |
| `push.sw.snoozed` | ১০ মিনিট পরে | In 10 minutes |  |
| `push.sw.failed` | লেখা যায়নি | That was not saved |  |
| `push.sw.failedBody` | অ্যাপ খুলে আবার চেষ্টা করুন। | Open the app and try again. |  |
| `push.sw.test` | পরীক্ষার বিজ্ঞপ্তি | Test notification |  |
| `push.sw.testBody` | এই ফোনে রিমাইন্ডার আসছে। | Reminders reach this device. |  |
| `push.sw.familyDose` | পরিবারের একজনের ওষুধের সময় হয়েছে | It is time for a family member's medicine |  |
| `push.sw.familyVaccine` | পরিবারের একজনের টিকার একটি তারিখ এসেছে | A family member's vaccination date has come |  |
| `push.sw.vaccine` | টিকার একটি তারিখ এসেছে | A vaccination date has come |  |
| `push.sw.task` | আপনার রিমাইন্ডারের সময় হয়েছে | It is time for your reminder |  |
| `push.sw.familyTask` | পরিবারের একজনের রিমাইন্ডারের সময় হয়েছে | It is time for a family member's reminder |  |
| `push.sw.done` | করেছি | Done |  |

## stk

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `stk.start` | কয়টা ওষুধ আছে, গুনে রাখুন | Count how many are left |  |
| `stk.what` | ওষুধের পাতা দেখে নিজে লিখুন। "খেয়েছি" চাপলে নিজে থেকে কমবে। সিরাপ হলে চামচ, ইনহেলার হলে চাপের হিসাব লিখতে পারেন। | Look at the pack and type the numbers yourself. Tapping Taken lowers the count. For a syrup you can count spoons, for an inhaler puffs. |  |
| `stk.left` | এখন কয়টা আছে | How many you have now |  |
| `stk.each` | একবারে কয়টা খান | How many you take each time |  |
| `stk.warnAt` | আর কয়টা থাকলে জানাব | Tell me when this many are left |  |
| `stk.bad` | তিনটি ঘরেই সংখ্যা লিখুন, যেমন ৩০, ১ আর ৫। একবারে কয়টা খান, তা শূন্য হবে না। | Type a number in all three boxes, such as 30, 1 and 5. How many you take each time can't be zero. |  |
| `stk.now` | আপনার হিসাবে আর {n}টি আছে। | By your count, {n} left. |  |
| `stk.low` | ফুরিয়ে আসছে, কিনে রাখার কথা ভাবুন। | Running low; think about buying more. |  |
| `stk.change` | হিসাব বদলান | Change the count |  |
| `stk.stop` | আর গুনব না | Stop counting |  |

## cal

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cal.add` | ফোনের ক্যালেন্ডারে যোগ করুন | Add to my phone's calendar |  |
| `cal.addDate` | {date} তারিখের ফলো-আপ ফোনের ক্যালেন্ডারে যোগ করুন | Add to my phone's calendar: follow-up on {date} |  |
| `cal.hint` | ফাইলটি খুললে ক্যালেন্ডারে যোগ হবে। কখন মনে করাবে, তা ক্যালেন্ডারে দেখে নিন। এতে শুধু তারিখ থাকে, রোগ বা ওষুধের কথা থাকে না। | Open the file to add it, then check in your calendar when it will alert you. It holds only the date, nothing about illness or medicines. |  |
| `cal.event` | ফলো-আপের দিন (SwasthyoID) | Follow-up day (SwasthyoID) |  |

## profile

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `profile.title` | জরুরি প্রোফাইল | Emergency profile |  |
| `profile.intro` | চালু করলে জরুরি অবস্থায় শুধু অনুমোদিত জরুরি ডাক্তার নিচে বেছে নেওয়া তথ্য দেখতে পারবেন, অল্প সময়ের জন্য। প্রতিবার দেখা হলে আপনাকে জানানো হবে। | When it's on, only an approved emergency doctor can see the fields you choose below, for a short time. You're told every time it's opened. |  |
| `profile.enable` | জরুরি প্রোফাইল চালু | Emergency profile on |  |
| `profile.fields` | কার্ডে কী থাকবে | What the card shows |  |
| `profile.f.blood_group` | রক্তের গ্রুপ | Blood group |  |
| `profile.f.allergies` | অ্যালার্জি | Allergies |  |
| `profile.f.reported_allergies` | আপনার নিজের বলা এলার্জি (যাচাই হয়নি) | Allergies you told us (not verified) |  |
| `profile.f.active_medications` | চলমান ওষুধ | Current medicines |  |
| `profile.f.conditions` | দীর্ঘমেয়াদি রোগ | Long-term conditions |  |
| `profile.f.emergency_contacts` | জরুরি যোগাযোগ | Emergency contacts |  |
| `profile.noVerified` | যাচাই করা তথ্য নেই | Nothing verified yet |  |
| `profile.contacts` | জরুরি যোগাযোগের মানুষ | Emergency contact people |  |
| `profile.contactName` | নাম | Name |  |
| `profile.contactPhone` | ফোন নম্বর | Phone number |  |
| `profile.addContact` | আরেকজন যোগ করুন | Add another person |  |
| `profile.removeContact` | সরান | Remove |  |
| `profile.save` | সংরক্ষণ করুন | Save |  |
| `profile.saved` | জরুরি প্রোফাইল সংরক্ষিত হয়েছে। | Emergency profile saved. |  |
| `profile.preview` | জরুরি কার্ডে যা দেখা যাবে | What the emergency card shows |  |
| `profile.off` | প্রোফাইল বন্ধ: জরুরি কার্ডে কিছুই দেখা যাবে না। | Profile off: the emergency card shows nothing. |  |

## bg

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `bg.reportedAllergies` | রোগীর নিজের বলা এলার্জি (যাচাই হয়নি) | Allergies the patient told of (not verified) |  |
| `bg.title` | জরুরি প্রবেশ (break-glass) | Emergency access (break-glass) |  |
| `bg.intro` | শুধু অচেতন বা অক্ষম রোগীর জরুরি অবস্থায়। কারণ ও প্রতিষ্ঠান বাধ্যতামূলক। প্রবেশ অডিট হয়, রোগীকে অ্যাপে জানানো হয়, আর পরে পর্যালোচনা হয়। জরুরি যোগাযোগের মানুষকে জানানো এখনো চালু হয়নি। | Only for an unconscious or incapable patient in an emergency. A reason and a facility are required. Access is audited, the patient is told in the app, and every session is reviewed later. Telling the emergency contact is not built yet. |  |
| `bg.reason` | কারণ | Reason |  |
| `bg.facility` | প্রতিষ্ঠান | Facility |  |
| `bg.open` | জরুরি কার্ড খুলুন | Open the emergency card |  |
| `bg.required` | কারণ ও প্রতিষ্ঠান দুটোই লিখুন। | Write both a reason and a facility. |  |
| `bg.source` | তথ্যগুলো রোগীর নথি থেকে নেওয়া। রোগী নিজেই মিলিয়ে থাকতে পারেন, যাচাইকারী নয়। | This comes from the patient's documents. The patient may have checked it, not a verifier. |  |
| `bg.cardTitle` | জরুরি কার্ড | Emergency card |  |
| `bg.expires` | সেশন শেষ হতে বাকি {time} | Session ends in {time} |  |
| `bg.expired` | সেশন শেষ। কার্ড আর দেখানো হচ্ছে না। | The session has ended. The card is no longer shown. |  |
| `bg.noProfile` | রোগীর জরুরি প্রোফাইল চালু নেই। দেখানোর মতো কিছু নেই। | The patient's emergency profile is off. There's nothing to show. |  |
| `bg.end` | কার্ড বন্ধ করুন | Close the card |  |

## dstatus

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `dstatus.pending` | আপনার BMDC নিবন্ধন যাচাই বাকি। যাচাই না হওয়া পর্যন্ত রোগীর সম্মতি চাইতে পারবেন না। | Your BMDC registration is waiting for verification. You can't request patient consent until it's verified. |  |
| `dstatus.none` | আপনার BMDC নিবন্ধন নম্বর জমা দিন। যাচাই না হওয়া পর্যন্ত রোগীর সম্মতি চাইতে পারবেন না। | Submit your BMDC registration number. You can't request patient consent until it's verified. |  |
| `dstatus.suspended` | আপনার অ্যাকাউন্ট স্থগিত। সব সক্রিয় প্রবেশাধিকার বন্ধ। | Your account is suspended. All active access is stopped. |  |
| `dstatus.toCredentials` | নিবন্ধন দেখুন | View registration |  |
| `dstatus.label.pending` | যাচাই বাকি | Waiting for verification |  |
| `dstatus.label.verified` | যাচাই হয়েছে | Verified |  |
| `dstatus.label.suspended` | স্থগিত | Suspended |  |

## req

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `req.title` | রোগীর সম্মতি চান | Request patient consent |  |
| `req.healthId` | রোগীর Health ID | Patient's Health ID |  |
| `req.healthIdHint` | রোগী তাঁর অ্যাপে যে নম্বরটি দেখাবেন, SID দিয়ে শুরু | The number the patient shows in their app, starting with SID |  |
| `req.badId` | Health ID হলো SID- আর তারপর দশটি অঙ্ক। | A Health ID is SID- followed by ten digits. |  |
| `req.categories` | যা দেখতে চান | What you want to see |  |
| `req.send` | সম্মতির অনুরোধ পাঠান | Send consent request |  |
| `req.notVerified` | যাচাই না হওয়া পর্যন্ত অনুরোধ পাঠানো যাবে না। | Requests can't be sent until you're verified. |  |
| `req.codeTitle` | রোগীর কাছ থেকে কোড নিন | Get the code from the patient |  |
| `req.codeNote` | রোগীর অ্যাপের সম্মতি পাতায় একটি এককালীন কোড এসেছে। রোগী রাজি থাকলে কোডটি আপনাকে বলবেন। | A one-time code is on the Consent page of the patient's app. If they agree, they'll tell you the code. |  |
| `req.code` | রোগীর বলা কোড | Code from the patient |  |
| `req.confirm` | কোড দিয়ে নিশ্চিত করুন | Confirm with the code |  |
| `req.cancel` | বাদ দিন | Cancel |  |
| `req.method` | রোগী কীভাবে নিশ্চিত করবেন | How the patient confirms |  |
| `req.method.otp` | রোগীর অ্যাপে আসা কোড, রোগী আপনাকে বলবেন | Code in the patient's app, read out to you |  |
| `req.method.qr` | এই পর্দায় QR, রোগী নিজের অ্যাপে অনুমতি দেবেন | QR on this screen, approved in the patient's own app |  |

## open

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `open.title` | এই সেশনে খোলা রোগী | Patients opened in this session |  |
| `open.none` | এখনো কোনো রোগী নেই। উপরে সম্মতি চান। | No patients yet. Request consent above. |  |
| `open.view` | রেকর্ড খুলুন | Open record |  |

## bar

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `bar.patient` | রোগী | Patient |  |
| `bar.expires` | সম্মতি শেষ হতে বাকি {time} | Consent ends in {time} |  |
| `bar.expired` | সম্মতির মেয়াদ শেষ। আবার সম্মতি চাইতে হবে। | The consent has ended. Request consent again. |  |
| `bar.revoked` | রোগী এই অনুমতি বন্ধ করেছেন। | The patient ended this access. |  |
| `bar.allowed` | অনুমতি: {what} | Allowed: {what} |  |
| `bar.alerts` | দেখা বাকি সতর্কতা: {n} | Open alerts: {n} |  |
| `bar.alertsFailed` | সতর্কতা আনা যায়নি | Alerts could not be loaded |  |

## ws

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `ws.record` | রোগীর রেকর্ড | Patient record |  |
| `ws.sections` | রেকর্ডের অংশ | Record sections |  |
| `ws.summary` | সারাংশ | Summary |  |
| `ws.search` | খুঁজুন | Search |  |
| `ws.unknown` | এই সেশনে এই রোগীর সম্মতি নেই। রোগী খুঁজুন পাতা থেকে সম্মতি চান। | There's no consent for this patient in this session. Request it from Find patient. |  |
| `ws.thresholds` | ভাইটাল সীমা | Vital thresholds |  |

## sum

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `sum.template` | টেমপ্লেট সারাংশ: AI ছাড়া, নথির সাথে মেলানো তথ্য থেকে সরাসরি তৈরি | Template summary: built straight from entries checked against a document, no AI |  |
| `sum.llm` | AI লেখা সারাংশ: প্রতিটি বাক্য উৎস ঘটনার সাথে যাচাই করা | AI-written summary: every sentence checked against its source events |  |
| `sum.generated` | তৈরি: {date} | Generated: {date} |  |
| `sum.s.medications_recorded` | নথিভুক্ত ওষুধ | Medications recorded |  |
| `sum.s.allergies` | অ্যালার্জি | Allergies |  |
| `sum.s.diagnoses` | রোগনির্ণয় | Diagnoses |  |
| `sum.s.labs` | ল্যাব ফল, পরীক্ষা ও তারিখ অনুযায়ী | Lab results, by test and date |  |
| `sum.s.visits` | ভিজিট | Visits |  |
| `sum.s.follow_ups` | বাকি ফলো-আপ | Pending follow-ups |  |
| `sum.none` | নথিতে নেই | Nothing recorded |  |
| `sum.notRecorded` | রোগনির্ণয় এখানে তথ্য হিসেবে রাখা হয় না। মূল নথি দেখুন। | Diagnoses aren't kept as data here. See the source documents. |  |
| `sum.asWritten` | ওষুধ, মাত্রা ও ফল নথিতে যেমন লেখা, ঠিক তেমনই দেখানো হয়েছে। | Medicines, doses and results are shown exactly as written in the documents. |  |
| `sum.fallback` | AI সারাংশ যাচাইয়ে টেকেনি, তাই টেমপ্লেট সারাংশ দেখানো হচ্ছে। | An AI summary didn't pass the check, so the template summary is shown. |  |
| `sum.truncated` | আরও {n}টি দেখানো হয়নি। টাইমলাইনে দেখুন। | {n} more not shown. See the timeline. |  |
| `sum.reported` | রোগীর নিজের দেওয়া, যাচাই হয়নি | Reported by patient, not verified |  |
| `sum.reportedNote` | এগুলো রোগীর নিজের মাপা বা লেখা। যাচাই করা তথ্য হিসেবে ব্যবহার করবেন না। এলার্জি, পুরোনো রোগ বা অপারেশনের পাশের তারিখটি রোগী যেদিন জানিয়েছেন সেদিনের। | The patient measured or wrote these. Don't treat them as verified data. The date beside an allergy, illness or operation is the day the patient told of it. |  |
| `sum.toldAllergy` | রোগী নিজে বলেছেন, যাচাই হয়নি। ওষুধের সাথে মিল আছে কি না, “সতর্কতা” অংশে আলাদা দেখুন: | Told by the patient, not verified. See “Alerts” for how it compares with the medicines: |  |
| `sum.new` | আপনি আগেরবার দেখার পর নতুন ({date}) | New since you last looked ({date}) |  |
| `sum.newNone` | এর পরে রেকর্ডে কিছু যোগ হয়নি। | Nothing was added to the record after that. |  |
| `sum.note` | রোগী যা বলতে চান | What the patient wants to say |  |
| `sum.noteWhat` | রোগীর নিজের কথা, {date} তারিখে লেখা। যাচাই করা তথ্য নয়। | The patient's own words, written on {date}. Not verified. |  |
| `sum.cite` | উৎস ঘটনা {n} | Source event {n} |  |
| `sum.flow` | সাম্প্রতিক তারিখ | Latest dates |  |

## chk

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `chk.title` | প্রেসক্রিপশনের নিরাপত্তা পরীক্ষা | Safety checks of prescriptions |  |
| `chk.none` | এখনো কোনো প্রেসক্রিপশন পরীক্ষা হয়নি। | No prescription has been checked yet. |  |
| `chk.status.queued` | পরীক্ষার অপেক্ষায় | Waiting to be checked |  |
| `chk.status.retrying` | কারিগরি কারণে পরীক্ষা হয়নি, আবার চেষ্টা চলছে | Not checked yet for a technical reason; trying again |  |
| `chk.status.completed` | পরীক্ষা হয়েছে: {n}টি সতর্কতা | Checked: {n} alerts |  |
| `chk.status.blocked` | পরীক্ষা হয়নি: নিরাপদে চালানো যায়নি | Not checked: the check couldn't run safely |  |
| `chk.status.failed` | পরীক্ষা হয়নি: কারিগরি সমস্যা। অ্যাডমিনকে জানান। | Not checked: technical failure. Tell the administrator. |  |
| `chk.reason.rule_load_error` | একটি অনুমোদিত নিয়ম পড়া যায়নি। | An approved rule couldn't be read. |  |
| `chk.reason.catalog_unavailable` | কোনো ওষুধের তালিকা চালু নেই। | No drug catalog is set up. |  |
| `chk.reason.infrastructure_error` | সিস্টেমের ত্রুটিতে পরীক্ষা থেমে গেছে। | A system error stopped the check. |  |
| `chk.unrecognised` | চেনা যায়নি, তাই পরীক্ষা হয়নি: | Not recognised, so not checked: |  |
| `chk.why.not_in_catalog` | তালিকায় নেই | not in the catalog |  |
| `chk.why.ambiguous` | একাধিক ওষুধের সাথে মেলে | matches more than one medicine |  |
| `chk.unnamed` | একটি ওষুধ (নাম লুকানো: অনুমতিতে টাইমলাইন নেই) | a medication (name hidden: the permission doesn't cover the timeline) |  |
| `chk.notRun` | যে পরীক্ষাগুলো এখনো চালানো যায় না: {list} | Checks that can't run yet: {list} |  |
| `chk.check.drug_disease` | ওষুধ ও রোগ (রোগনির্ণয় রাখা হয় না) | drug and condition (diagnoses aren't recorded) |  |
| `chk.check.allergy_class` | ওষুধের শ্রেণি অনুযায়ী অ্যালার্জি | allergy by drug class |  |
| `chk.check.duplicate_class` | একই শ্রেণির ওষুধ দুবার | the same drug class twice |  |
| `chk.check.class_lookback` | একই শ্রেণির সাম্প্রতিক কোর্স | a recent course of the same class |  |
| `chk.check.patient_reported_allergy` | রোগীর নিজের বলা অ্যালার্জি (আলাদা করে দেখানো হয়) | allergies the patient told of (shown separately) |  |

## srch

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `srch.label` | রেকর্ডে খুঁজুন | Search the record |  |
| `srch.hint` | শুধু রোগীর দেওয়া অনুমতির মধ্যে খোঁজা হয়। | Only what the patient allowed is searched. |  |
| `srch.none` | কিছু পাওয়া যায়নি। | Nothing found. |  |
| `srch.event` | ঘটনাটি টাইমলাইনে দেখুন | View the event on the timeline |  |

## al

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `al.none` | খোলা কোনো সতর্কতা নেই। | No open alerts. |  |
| `al.notDiagnosis` | সতর্কতা রোগনির্ণয় নয়, আর সতর্কতা না থাকা মানেও নিরাপদ নয়। | An alert is never a diagnosis, and no alert never means safe. |  |
| `al.rule` | নিয়ম | Rule |  |
| `al.sev.contraindicated` | কন্ট্রাইন্ডিকেটেড | Contraindicated |  |
| `al.sev.major` | গুরুতর | Major |  |
| `al.sev.moderate` | মাঝারি | Moderate |  |
| `al.sev.minor` | সামান্য | Minor |  |
| `al.evidence` | যে ঘটনা থেকে | Triggering events |  |
| `al.source` | মূল প্রেসক্রিপশন দেখুন | View the source prescription |  |
| `al.see` | সতর্কতা দেখুন | See the alerts |  |
| `al.ack` | স্বীকার করুন | Acknowledge |  |
| `al.override` | কারণসহ উপেক্ষা করুন | Override with a reason |  |
| `al.reason` | উপেক্ষার কারণ (বাধ্যতামূলক) | Reason for the override (required) |  |
| `al.reasonRequired` | উপেক্ষা করতে কারণ লিখুন। | Write a reason to override. |  |
| `al.submitOverride` | উপেক্ষা নিশ্চিত করুন | Confirm override |  |
| `al.acknowledged` | স্বীকার করা হয়েছে | Acknowledged |  |
| `al.overridden` | উপেক্ষা করা হয়েছে · কারণ: {reason} | Overridden · reason: {reason} |  |
| `al.allPatients` | এই সেশনে খোলা রোগীদের সতর্কতা | Alerts for patients opened in this session |  |
| `al.noneOpen` | নিরাপত্তা তথ্য দেখার সম্মতিসহ কোনো রোগী এখন খোলা নেই। সম্মতি চাইতে যান: | No patient is open now whose consent covers safety information. Ask for consent here: |  |

## cred

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cred.title` | আমার নিবন্ধন | My registration |  |
| `cred.number` | BMDC নিবন্ধন নম্বর | BMDC registration number |  |
| `cred.submit` | যাচাইয়ের জন্য জমা দিন | Submit for verification |  |
| `cred.submitted` | জমা হয়েছে। একজন অ্যাডমিন যাচাই করবেন। | Submitted. An admin will verify it. |  |
| `cred.current` | জমা দেওয়া নম্বর | Submitted number |  |
| `cred.status` | অবস্থা | Status |  |
| `cred.doc` | সনদের ছবি (JPEG বা PNG) | Certificate photo (JPEG or PNG) |  |
| `cred.docHelp` | BMDC সনদের পরিষ্কার একটি ছবি বা স্ক্যান। শুধু অ্যাডমিন এটি দেখবেন; ছবির অবস্থান ও অন্য তথ্য মুছে রাখা হয়। | A clear photo or scan of your BMDC certificate. Only an admin sees it; its location and other details are removed. |  |
| `cred.docUpload` | ছবি আপলোড করুন | Upload photo |  |
| `cred.docDone` | সনদের ছবি জমা হয়েছে। | Certificate photo submitted. |  |
| `cred.docHave` | সনদের ছবি জমা দেওয়া আছে। নতুন ছবি দিলে আগেরটি বদলে যাবে। | A certificate photo is on file. A new photo replaces it. |  |

## dview

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `dview.title` | নথির ছবি (শুধু দেখা) | Document photos (view only) |  |

## care

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `care.title` | যাঁদের দেখাশোনা করি | People I care for |  |
| `care.intro` | রোগী যতটুকু অনুমতি দিয়েছেন, শুধু ততটুকুই এখানে করা যায়। রোগী যেকোনো সময় অনুমতি বন্ধ করতে পারেন। | You can do only what the patient allowed. The patient can stop your access at any time. |  |
| `care.none` | এখন কারও সক্রিয় অনুমতি নেই। | No one has given you active access right now. |  |
| `care.approved` | অনুমতি সক্রিয় হয়েছে। | Access is now active. |  |
| `care.until` | মেয়াদ {date} পর্যন্ত | Until {date} |  |
| `care.open` | {name}-এর রেকর্ড খুলুন | Open {name}'s record |  |
| `care.askTitle` | অনুমতি চান | Ask for access |  |
| `care.healthId` | রোগীর Health ID | Patient's Health ID |  |
| `care.scopes` | যে কাজের অনুমতি চান | What you ask to do |  |
| `care.days` | কত দিনের জন্য | For how many days |  |
| `care.daysHint` | এক থেকে নব্বই দিন। সাধারণত ত্রিশ দিন। | 1 to 90 days; usually 30. |  |
| `care.never` | পরিচর্যাকারী কখনো নথি যাচাই, সম্মতি দেওয়া বা বন্ধ করা, অথবা রোগীর প্রবেশ ইতিহাস দেখতে পারেন না। | A caregiver can never verify documents, grant or stop consent, or see the patient's access history. |  |
| `care.send` | অনুরোধ পাঠান | Send request |  |
| `care.sent` | অনুরোধ পাঠানো হয়েছে ({id})। রোগী নিজের অ্যাপে অনুমতি দিতে পারেন, অথবা সেখানে দেখানো কোডটি আপনাকে বলতে পারেন। | Request sent ({id}). The patient can approve it in their app, or read you the code shown there. |  |
| `care.confirm` | কোড দিয়ে নিশ্চিত করুন | Confirm with the code |  |
| `care.actingFor` | আপনি {name}-এর হয়ে কাজ করছেন | You are acting for {name} |  |
| `care.back` | আমার তালিকায় ফিরুন | Back to my list |  |
| `care.noAccess` | এই রোগীর রেকর্ডে আপনার এখন কোনো সক্রিয় অনুমতি নেই। | You have no active access to this patient's record now. |  |
| `care.noScope` | রোগী এই কাজের অনুমতি দেননি। | The patient hasn't allowed this. |  |
| `care.documents` | নথি | Documents |  |
| `care.allDocs` | সব নথি | All documents |  |
| `care.upload` | এঁর নথি আপলোড | Upload for them |  |

## rule

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `rule.note` | শুধু অনুমোদিত নিয়ম চলে। নিয়মের বিষয়বস্তু ক্লিনিক্যাল রিভিউয়ারের লেখা; [রিভিউয়ার-অনুমোদন বাকি] চিহ্নিত সবকিছু শুধু জায়গা রাখা। | Only approved rules run. Rule content is written by the clinical reviewer; everything marked [REVIEWER-PENDING] is a placeholder. |  |
| `rule.filter` | নিয়মের ধরন | Rule type |  |
| `rule.allTypes` | সব ধরন | All types |  |
| `rule.draftTitle` | নতুন নিয়মের খসড়া | Draft a new rule |  |
| `rule.newVersionOf` | {id}-এর নতুন সংস্করণ | New version of {id} |  |
| `rule.type` | ধরন | Type |  |
| `rule.severity` | তীব্রতা | Severity |  |
| `rule.noSeverity` | প্রযোজ্য নয় | Not applicable |  |
| `rule.definition` | সংজ্ঞা (JSON) | Definition (JSON) |  |
| `rule.definitionHint` | ক্লিনিক্যাল রিভিউয়ারের লেখা ও স্বাক্ষর করা বিষয়বস্তু। অনুমোদনের আগে কিছুই চলে না। | Content written and signed by the clinical reviewer. Nothing runs before it is approved. |  |
| `rule.badJson` | সংজ্ঞাটি একটি JSON অবজেক্ট হতে হবে। | The definition must be a JSON object. |  |
| `rule.explanationBn` | ব্যাখ্যা (বাংলা) | Explanation (Bangla) |  |
| `rule.explanationEn` | ব্যাখ্যা (ইংরেজি) | Explanation (English) |  |
| `rule.saveDraft` | খসড়া সংরক্ষণ করুন | Save draft |  |
| `rule.saved` | খসড়া সংরক্ষিত। অনুমোদনের আগে এটি চলবে না। | Draft saved. It won't run until it is approved. |  |
| `rule.approved` | নিয়ম অনুমোদিত। আগের অনুমোদিত সংস্করণ আর চলবে না। | Rule approved. The earlier approved version no longer runs. |  |
| `rule.rejected` | খসড়া বাতিল হয়েছে। | Draft rejected. |  |
| `rule.none` | এই ধরনের কোনো নিয়ম নেই। | No rules of this type. |  |
| `rule.version` | সংস্করণ {n} | version {n} |  |
| `rule.by` | লিখেছেন {name}, {date} | Written by {name}, {date} |  |
| `rule.reviewedBy` | পর্যালোচনা {name}, {date} | reviewed by {name}, {date} |  |
| `rule.rejectedBecause` | বাতিলের কারণ: {reason} | Rejected because: {reason} |  |
| `rule.rejectReason` | বাতিলের কারণ | Reason for rejecting |  |
| `rule.reject` | বাতিল করুন | Reject |  |
| `rule.approve` | অনুমোদন দিন | Approve |  |
| `rule.newVersion` | নতুন সংস্করণের খসড়া | Draft a new version |  |
| `rule.approveAsk` | {id} সংস্করণ {n} অনুমোদন দেবেন? অনুমোদনের পর এটি চলবে, আগের সংস্করণ বন্ধ হবে। | Approve {id} version {n}? Once approved it runs, and the earlier version stops. |  |
| `rule.type.ddi` | ওষুধে-ওষুধে প্রতিক্রিয়া | Drug-drug interaction |  |
| `rule.type.allergy` | অ্যালার্জি | Allergy |  |
| `rule.type.duplicate` | একই চিকিৎসা দুবার | Duplicate therapy |  |
| `rule.type.drug_disease` | ওষুধ ও রোগ | Drug-disease |  |
| `rule.type.class_lookback` | সাম্প্রতিক একই শ্রেণির কোর্স | Recent same-class course |  |
| `rule.type.vital_threshold` | ভাইটালের সীমা | Vital threshold |  |
| `rule.type.vital_plausibility` | ভাইটালের সম্ভাব্য মান | Vital plausibility |  |
| `rule.type.red_flag` | বিপদচিহ্ন | Red flag |  |
| `rule.type.emergency_message` | জরুরি বার্তা | Emergency message |  |
| `rule.type.triage_guide` | লক্ষণ নির্দেশিকা | Triage guide |  |
| `rule.status.draft` | খসড়া | Draft |  |
| `rule.status.approved` | অনুমোদিত | Approved |  |
| `rule.status.rejected` | বাতিল | Rejected |  |
| `rule.withdraw` | তুলে নিন | Withdraw |  |
| `rule.withdrawReason` | কেন তুলে নিচ্ছেন | Reason for withdrawing |  |
| `rule.withdrawn` | তুলে নেওয়া হয়েছে। রোগীরা এটি আর দেখবেন না। | Withdrawn. Patients no longer see it. |  |
| `rule.withdrawnBy` | তুলে নিয়েছেন {name}, {date} | Withdrawn by {name}, {date} |  |
| `rule.withdrawnBecause` | তুলে নেওয়ার কারণ: {reason} | Withdrawn because: {reason} |  |
| `rule.type.first_aid` | প্রাথমিক চিকিৎসার কার্ড | First-aid card |  |
| `rule.status.withdrawn` | তুলে নেওয়া | Withdrawn |  |
| `rule.type.vaccine_schedule` | টিকার সূচি | Vaccination schedule |  |
| `rule.status.superseded` | পুরোনো সংস্করণ | Superseded |  |

## card

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `card.titleBn` | শিরোনাম (বাংলা) | Title (Bangla) |  |
| `card.titleEn` | শিরোনাম (ইংরেজি) | Title (English) |  |
| `card.step` | ধাপ {n} | Step {n} |  |
| `card.bn` | বাংলা | Bangla |  |
| `card.en` | ইংরেজি | English |  |
| `card.addStep` | আরেকটি ধাপ যোগ করুন | Add another step |  |
| `card.removeStep` | ধাপ {n} বাদ দিন | Remove step {n} |  |
| `card.sourceName` | উৎসের নাম | Name of the source |  |
| `card.sourceDate` | উৎসের তারিখ | Date of the source |  |
| `card.sourceUrl` | উৎসের ঠিকানা (https, থাকলে) | Address of the source (https, if any) |  |
| `card.aboutBn` | কখন কাজে লাগবে (বাংলা) | When to use it (Bangla) |  |
| `card.aboutEn` | কখন কাজে লাগবে (ইংরেজি) | When to use it (English) |  |

## content

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `content.source` | উৎস: | Source: |  |
| `content.approved` | চিকিৎসকের অনুমোদন {date} | approved by a clinician {date} |  |

## fam

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `fam.title` | পরিবার | Family |  |
| `fam.desc` | ফোন নেই এমন সন্তান বা আত্মীয়ের রেকর্ড রাখুন | Keep a record for a child or relative without a phone |  |
| `fam.intro` | যাঁর নিজের ফোন নেই, যেমন ছোট সন্তান বা বয়স্ক মা-বাবা, তাঁর জন্য আলাদা রেকর্ড খুলুন। তাঁর তথ্য আপনার রেকর্ডের সঙ্গে মিশবে না। | Open a separate record for someone who has no phone of their own, such as a small child or an elderly parent. Their information never mixes with yours. |  |
| `fam.phones` | রেকর্ডগুলো শুধু আপনার অ্যাকাউন্ট দিয়েই খোলা যায়। আপনার পাসওয়ার্ড হারালে এগুলোও আর খোলা যাবে না। | These records open only through your account. If you lose your password, they can't be opened either. |  |
| `fam.none` | এখনো কাউকে যোগ করেননি। | You have not added anyone yet. |  |
| `fam.added` | {name} যোগ হয়েছেন। | {name} has been added. |  |
| `fam.viewing` | দেখছেন | Viewing |  |
| `fam.back` | নিজের রেকর্ডে ফিরুন | Back to my record |  |
| `fam.open` | এই রেকর্ডটিই এখন খোলা আছে। | This record is open now. |  |
| `fam.see` | {name}-এর রেকর্ড দেখুন | See {name}'s record |  |
| `fam.hid` | Health ID | Health ID |  |
| `fam.unread` | না পড়া বার্তা: {n} | Unread notices: {n} |  |
| `fam.rel` | তিনি আপনার কে? | Who are they to you? |  |
| `fam.rel.child` | সন্তান | My child |  |
| `fam.rel.parent` | মা বা বাবা | My mother or father |  |
| `fam.rel.spouse` | স্বামী বা স্ত্রী | My husband or wife |  |
| `fam.rel.sibling` | ভাই বা বোন | My brother or sister |  |
| `fam.rel.other` | অন্য কেউ | Someone else |  |
| `fam.relRequired` | তিনি আপনার কে, বেছে নিন। | Choose who they are to you. |  |
| `fam.addTitle` | কাউকে যোগ করুন | Add someone |  |
| `fam.name` | তাঁর নাম | Their name |  |
| `fam.nameRequired` | তাঁর নাম লিখুন। | Enter their name. |  |
| `fam.sure` | আমি তাঁর দেখাশোনা করি এবং তাঁর হয়ে এই রেকর্ড রাখছি | I look after this person and keep this record for them |  |
| `fam.sureHint` | এটি আপনার নিজের কথা; আমরা সম্পর্কটি যাচাই করি না। | This is your own statement; we do not check the relationship. |  |
| `fam.sureRequired` | যোগ করতে এখানে টিক দিন। | Tick this box to add them. |  |
| `fam.add` | যোগ করুন | Add |  |
| `fam.handover` | রেকর্ডটি তাঁর হাতে দিন | Hand over to them |  |
| `fam.handoverBody` | তাঁর নিজের ফোন হলে পুরো রেকর্ড তাঁর হাতে দিন। এরপর আপনি আর তাঁর রেকর্ড দেখতে পাবেন না, যদি না তিনি অনুমতি দেন। | When they have a phone of their own, give them the whole record. After that you can't see it any more unless they allow it. |  |
| `fam.handoverGo` | কোড নিন | Get the code |  |
| `fam.password` | আপনার নিজের পাসওয়ার্ড | Your own password |  |
| `fam.handoverSteps` | {name} নিজের ফোনে যা করবেন | What {name} does on their own phone |  |
| `fam.step.open` | এই ঠিকানা খুলবেন: | Open this address: |  |
| `fam.step.id` | Health ID লিখবেন: | Enter this Health ID: |  |
| `fam.step.code` | এই কোড লিখবেন: | Enter this code: |  |
| `fam.step.own` | নিজের মোবাইল নম্বর ও একটি নতুন পাসওয়ার্ড দেবেন। | Give their own mobile number and a new password. |  |
| `fam.codeUntil` | কোডটি {time} পর্যন্ত চলবে। শুধু তাঁকেই দিন। | The code works until {time}. Give it only to them. |  |
| `fam.done` | ঠিক আছে | Done |  |
| `fam.ownOnly` | এই পাতাটি শুধু আপনার নিজের জন্য। দেখতে হলে নিজের রেকর্ডে ফিরুন। | This page is only about you. Go back to your own record to see it. |  |
| `fam.accountIntro` | তাঁর আলাদা পাসওয়ার্ড বা নম্বর নেই। এখান থেকে শুধু তাঁর রেকর্ড মুছে ফেলা যায়। | They have no password or number of their own. Here you can only delete their record. |  |
| `fam.del.title` | তাঁর রেকর্ড মুছে ফেলা | Delete their record |  |
| `fam.del.intro` | তাঁর রেকর্ড স্থায়ীভাবে মুছে ফেলতে পারেন। আপনার নিজের রেকর্ড যেমন আছে তেমনই থাকবে। | You can delete their record for good. Your own record stays as it is. |  |
| `fam.del.nowBody` | তাঁর তথ্য দেখার সব অনুমতি শেষ হবে, শুধু আপনি দেখতে পাবেন। তাঁর অ্যাপয়েন্টমেন্ট বাতিল হবে, আর ওষুধের রিমাইন্ডার থামবে। | Everyone's permission to see their record ends; only you can still see it. Their appointments are cancelled, and their medicine reminders stop. |  |
| `fam.del.afterBody` | তাঁর সব রেকর্ড আর নথির ছবি স্থায়ীভাবে মুছে যাবে। তখন আর ফেরত আনা যাবে না। এর আগে যেকোনো দিন তাঁর রেকর্ড খুলে সিদ্ধান্ত বদলাতে পারবেন। | Everything in their record and their document photos are deleted for good. They can't be brought back then. Until that day you can open their record and change your mind. |  |
| `fam.del.kept` | শুধু একটি জিনিস থাকবে: কে কখন তথ্য দেখেছেন তার খাতা। সেখানে তাঁর নাম নেই, আছে শুধু একটি এলোমেলো চিহ্ন। | One thing stays: the log of who looked at a record and when. It does not have their name, only a random mark. |  |
| `fam.del.exportFirst` | আগে তাঁর তথ্যের একটি ফাইল রেখে দিন: | Keep a file of their data first: |  |
| `fam.del.sure` | বুঝেছি, {days} দিন পর তাঁর সব তথ্য মুছে যাবে | I understand that all their data is deleted after {days} days |  |
| `fam.del.waiting` | তাঁর রেকর্ড {date} তারিখে মুছে যাবে | Their record will be deleted on {date} |  |
| `fam.del.cancel` | মুছবেন না, রেকর্ডটি রাখুন | Don't delete, keep the record |  |
| `fam.del.notice` | তাঁর রেকর্ড মুছে ফেলার অনুরোধ করা হয়েছে। আপনি না করে থাকলে এখনই তাঁর অ্যাকাউন্ট পাতায় গিয়ে বাতিল করুন, আর নিজের পাসওয়ার্ড বদলান। | Deletion of their record was requested. If that wasn't you, go to their account page now, stop it, and change your own password. |  |

## over

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `over.title` | নিজের রেকর্ড বুঝে নিন | Take over your own record |  |
| `over.ask` | এত দিন অন্য কেউ আপনার রেকর্ড রাখতেন? | Has someone else kept your record until now? |  |
| `over.intro` | যিনি আপনার রেকর্ড রাখতেন, তাঁর অ্যাপ থেকে Health ID আর কোড নিন। এরপর রেকর্ডটি শুধু আপনার নম্বর দিয়ে খুলবে। | Get the Health ID and the code from the app of the person who kept your record. After this the record opens only with your number. |  |
| `over.id` | আপনার Health ID | Your Health ID |  |
| `over.code` | তাঁর দেওয়া কোড | The code they gave you |  |
| `over.codeHint` | ৬ অঙ্কের কোড; ৩০ মিনিট চলে। | A 6-digit code; it works for 30 minutes. |  |
| `over.idRequired` | Health ID লিখুন। | Enter the Health ID. |  |
| `over.codeRequired` | কোডটি লিখুন। | Enter the code. |  |
| `over.wrong` | Health ID বা কোড ভুল, অথবা কোডের মেয়াদ শেষ। দরকার হলে নতুন কোড নিন। | The Health ID or the code is wrong, or the code has expired. Ask for a new code if you need one. |  |

## vs

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `vs.title` | টিকার সূচি | Vaccination schedule |  |
| `vs.upcoming` | সামনে | Coming up |  |
| `vs.reached` | যেগুলোর তারিখ হয়ে গেছে | Dates that have come |  |
| `vs.recorded` | আপনি লিখে রেখেছেন | Written down by you |  |
| `vs.reachedNote` | নিয়ে থাকলে লিখে রাখুন। না নিয়ে থাকলে বা মনে না থাকলে স্বাস্থ্যকর্মীকে জিজ্ঞেস করুন। | If you had it, write it down. If you did not, or don't remember, ask a health worker. |  |
| `vs.had` | নিয়েছি | I had it |  |
| `vs.hadOne` | নিয়েছি: {name} | I had it: {name} |  |
| `vs.ask` | তারিখগুলো আপনার জন্মতারিখ থেকে হিসাব করা। টিকা নেওয়ার আগে স্বাস্থ্যকর্মী বা ডাক্তারের সঙ্গে কথা বলুন। | The dates are counted from your date of birth. Talk to a health worker or doctor before a vaccination. |  |
| `vs.linked` | এটি টিকার সূচির একটি ডোজ হিসেবে লেখা হবে। | This will be saved as a dose of the vaccination schedule. |  |
| `vs.unlink` | সূচি থেকে আলাদা করুন | Take it off the schedule |  |
| `vs.row` | ডোজ {n} | Dose {n} |  |
| `vs.vaccineBn` | টিকার নাম (বাংলা) | Vaccine name (Bangla) |  |
| `vs.vaccineEn` | টিকার নাম (ইংরেজি) | Vaccine name (English) |  |
| `vs.doseBn` | কোন ডোজ (বাংলা) | Which dose (Bangla) |  |
| `vs.doseEn` | কোন ডোজ (ইংরেজি) | Which dose (English) |  |
| `vs.age` | জন্মের কত পরে | How long after birth |  |
| `vs.unit` | একক | Unit |  |
| `vs.unit.days` | দিন | days |  |
| `vs.unit.weeks` | সপ্তাহ | weeks |  |
| `vs.unit.months` | মাস | months |  |
| `vs.unit.years` | বছর | years |  |
| `vs.add` | আরেকটি ডোজ যোগ করুন | Add another dose |  |
| `vs.remove` | ডোজ {n} বাদ দিন | Remove dose {n} |  |
| `vs.aboutBn` | সূচিটি কাদের জন্য (বাংলা) | Who the schedule is for (Bangla) |  |
| `vs.aboutEn` | সূচিটি কাদের জন্য (ইংরেজি) | Who the schedule is for (English) |  |

## bgr

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `bgr.intro` | প্রতিটি জরুরি প্রবেশ শেষ হলে এখানে আসে। কে, কেন, কোথায়, কখন আর কার্ডের কোন ঘর দেখানো হয়েছিল, শুধু তা দেখা যায়; রোগী বা তথ্যের মান নয়। | Every break-glass session comes here once it ends. You see who, why, where, when and which card fields were shown; never the patient or the values. |  |
| `bgr.pending` | পর্যালোচনা বাকি | Waiting for review |  |
| `bgr.nonePending` | পর্যালোচনা বাকি নেই। | Nothing is waiting for review. |  |
| `bgr.done` | পর্যালোচনা হয়েছে | Reviewed |  |
| `bgr.status.review_pending` | পর্যালোচনা বাকি | Waiting for review |  |
| `bgr.status.justified` | ন্যায্য | Justified |  |
| `bgr.status.unjustified` | অন্যায্য | Unjustified |  |
| `bgr.when` | সময় | When |  |
| `bgr.fields` | দেখানো ঘর | Fields shown |  |
| `bgr.noFields` | কোনো ঘর দেখানো হয়নি | No fields were shown |  |
| `bgr.note` | মন্তব্য | Note |  |
| `bgr.noteHint` | অন্যায্য হলে কারণ লেখা বাধ্যতামূলক। | Required when the access was not justified. |  |
| `bgr.justified` | ন্যায্য | Justified |  |
| `bgr.unjustified` | অন্যায্য | Unjustified |  |
| `bgr.noteWas` | মন্তব্য: {note} | Note: {note} |  |
| `bgr.suspended` | {name}-এর জরুরি প্রবেশাধিকার স্থগিত। | {name}'s emergency access is suspended. |  |

## cr

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `cr.intro` | অনুমোদনের আগে BMDC নিবন্ধন নম্বর আর সনদের ছবি মিলিয়ে দেখুন। | Check the BMDC registration number and the certificate photo before approving. |  |
| `cr.showDoc` | সনদের ছবি দেখুন | Show certificate photo |  |
| `cr.hideDoc` | ছবি লুকান | Hide photo |  |
| `cr.noDoc` | কোনো ছবি জমা হয়নি | No photo submitted |  |
| `cr.needsDoc` | সনদের ছবি জমা না হওয়া পর্যন্ত অনুমোদন দেওয়া যাবে না। | Approval is possible only after the certificate image is uploaded. |  |
| `cr.docAlt` | {name}-এর BMDC সনদের ছবি | BMDC certificate photo of {name} |  |
| `cr.pending` | অনুমোদন বাকি | Waiting for approval |  |
| `cr.nonePending` | অনুমোদন বাকি নেই। | Nothing is waiting for approval. |  |
| `cr.verified` | যাচাই হওয়া ডাক্তার | Verified doctors |  |
| `cr.noneVerified` | যাচাই হওয়া কোনো ডাক্তার নেই। | No verified doctors. |  |
| `cr.approve` | অনুমোদন দিন | Approve |  |
| `cr.approveAsk` | {name}-এর নিবন্ধন ({number}) অনুমোদন দেবেন? | Approve {name}'s registration ({number})? |  |
| `cr.approved` | {name}-এর নিবন্ধন অনুমোদিত। | {name}'s registration is approved. |  |
| `cr.reject` | বাতিল করুন | Reject |  |
| `cr.rejectReason` | বাতিলের কারণ | Reason for rejecting |  |
| `cr.rejected` | {name}-এর নিবন্ধন বাতিল হয়েছে। তিনি আবার জমা দিতে পারবেন। | {name}'s registration was rejected. They can submit again. |  |
| `cr.suspend` | স্থগিত করুন | Suspend |  |
| `cr.suspendReason` | স্থগিতের কারণ | Reason for suspending |  |
| `cr.suspended` | {name} স্থগিত। তাঁর সব সক্রিয় সম্মতিও স্থগিত। | {name} is suspended, and so are all their active consents. |  |

## catalog

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `catalog.licence` | ওষুধের তালিকার উৎস ও লাইসেন্স এখনো ঠিক হয়নি। প্রকৃত তালিকা আমদানি করবেন না; এই প্রোটোটাইপ পাঠানো ফাইল সংরক্ষণ করে না। | The drug catalog's source and licence aren't decided yet. Don't import a real catalog; this prototype keeps nothing it receives. |  |
| `catalog.file` | তালিকার ফাইল (CSV) | Catalog file (CSV) |  |
| `catalog.hint` | শুধু সিনথেটিক পরীক্ষার ফাইল। | Synthetic test files only. |  |
| `catalog.send` | আমদানির জন্য পাঠান | Send for import |  |
| `catalog.source` | ফাইলটি কোথা থেকে এবং কোন শর্তে পাওয়া | Where the file came from, and on what terms |  |
| `catalog.sourceHint` | যেমন: উৎস, লাইসেন্স বা অনুমতি, কবে নেওয়া। এটি ফাইলের পরিচয়ের সঙ্গে সংরক্ষিত থাকবে। | For example: the source, the licence or permission, when it was obtained. It is kept with the file's fingerprint. |  |
| `catalog.reportTitle` | যাচাইয়ের ফলাফল | Validation report |  |
| `catalog.validated` | {file} ({size} কিলোবাইট) যাচাই করা হয়েছে। | {file} ({size} KB) was validated. |  |
| `catalog.notStored` | ফাইলের কোনো তথ্য রাখা হয়নি; শুধু হ্যাশ, আকার, এই সংখ্যাগুলো আর উৎসের বিবরণ রাখা হয়েছে। কাজের তালিকা বদলায়নি। | None of the file's data was kept: only its hash, size, these counts and the source statement. The working catalog is unchanged. |  |
| `catalog.r.rows` | মোট সারি | Rows |  |
| `catalog.r.matchable` | মেলানো যায় এমন সারি | Rows that can be matched |  |
| `catalog.r.unmatchable` | ব্র্যান্ড বা জেনেরিক নাম নেই এমন সারি | Rows with no brand or generic name |  |
| `catalog.r.duplicate_groups` | হুবহু একই সারির দল | Groups of identical rows |  |
| `catalog.r.near_duplicate_groups` | প্রায় একই সারির দল | Groups of near-identical rows |  |
| `catalog.r.brands_with_several_generics` | একাধিক জেনেরিক নামের ব্র্যান্ড | Brands with several generic names |  |
| `catalog.r.products_with_several_manufacturers` | একাধিক প্রস্তুতকারকের পণ্য | Products with several manufacturers |  |

## audit

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `audit.intro` | শুধু মেটাডেটা: নাম, ফোন, আইপি, ডিভাইস বা চিকিৎসার তথ্য নেই। মানুষ ও রেকর্ড ছোট ছদ্মনাম নম্বরে দেখানো হয়। | Metadata only: no name, phone, IP address, device or clinical content. People and records appear as short pseudonymous references. |  |
| `audit.intact` | হ্যাশ চেইন অক্ষত: {n}টি এন্ট্রি যাচাই, {at}। | Hash chain intact: {n} entries checked, {at}. |  |
| `audit.broken` | হ্যাশ চেইন ভাঙা, এন্ট্রি {id} থেকে। এখনই তদন্ত করুন। | The hash chain is broken from entry {id}. Investigate now. |  |
| `audit.filters` | অডিট ছাঁকনি | Audit filters |  |
| `audit.action` | কাজের নাম শুরু হয় | Action starts with |  |
| `audit.actionHint` | যেমন rule, auth বা GET /patients (রেকর্ড দেখা) | For example rule, auth or GET /patients (reading a record) |  |
| `audit.result` | ফল | Result |  |
| `audit.role` | ভূমিকা | Role |  |
| `audit.any` | যেকোনো | Any |  |
| `audit.apply` | দেখান | Show |  |
| `audit.none` | কোনো এন্ট্রি মেলেনি। | No entries match. |  |
| `audit.caption` | অডিট এন্ট্রি, নতুনটি আগে | Audit entries, newest first |  |
| `audit.csv` | এই তালিকা CSV ফাইলে নামান | Download this list as a CSV file |  |
| `audit.at` | সময় | Time |  |
| `audit.actor` | কে | Who |  |
| `audit.purpose` | উদ্দেশ্য | Purpose |  |
| `audit.reason` | কারণ | Reason |  |
| `audit.patient` | রোগী | Patient |  |
| `audit.hashes` | আগের → এই হ্যাশ | Previous → this hash |  |
| `audit.prev` | আগের হ্যাশ, তারপর এই এন্ট্রির হ্যাশ: | Previous hash, then this entry's hash: |  |
| `audit.textHidden` | লেখা লুকানো | Text hidden |  |
| `audit.colAction` | কাজ | Action |  |
| `audit.allow` | অনুমোদিত | Allowed |  |
| `audit.deny` | প্রত্যাখ্যাত | Denied |  |

## staff

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `staff.intro` | যাচাইকারী আর ক্লিনিক্যাল রিভিউয়ারের অ্যাকাউন্ট এখানে খোলা হয়; রিভিউয়ার বা অ্যাডমিন নিজে নিবন্ধন করতে পারেন না। ডাক্তার অনুমোদন পান BMDC নিবন্ধন দিয়ে। | Verifier and clinical reviewer accounts are created here; nobody can register as a reviewer or admin. Doctors are approved through their BMDC registration. |  |
| `staff.pending` | অনুমোদন বাকি নিবন্ধন | Registrations waiting for approval |  |
| `staff.nonePending` | কোনো নিবন্ধন অনুমোদনের অপেক্ষায় নেই। | No registration is waiting for approval. |  |
| `staff.approveAsk` | {name} ({role})-এর অ্যাকাউন্ট অনুমোদন দেবেন? | Approve the account of {name} ({role})? |  |
| `staff.approved` | {name}-এর অ্যাকাউন্ট অনুমোদিত। | {name}'s account is approved. |  |
| `staff.addTitle` | নতুন কর্মী অ্যাকাউন্ট | New staff account |  |
| `staff.phoneHint` | এই নম্বর আর নিচের পাসওয়ার্ড দিয়ে লগইন হবে | They sign in with this number and the password below |  |
| `staff.passwordHint` | কমপক্ষে ৮ অক্ষর। পাসওয়ার্ডটি তাঁকে জানিয়ে দিন, আর ঢোকার পর বদলে নিতে বলুন। | At least 8 characters. Tell it to them, and ask them to change it after signing in. |  |
| `staff.passwordSet` | {name}-এর নতুন পাসওয়ার্ড বসানো হয়েছে। তাঁর সব ডিভাইস থেকে লগআউট হয়েছে। | {name} has a new password, and was signed out on every device. |  |
| `staff.add` | অ্যাকাউন্ট খুলুন | Create account |  |
| `staff.added` | {name}-এর অ্যাকাউন্ট খোলা হয়েছে। তিনি এখন লগইন করতে পারবেন। | {name}'s account is created. They can sign in now. |  |
| `staff.active` | সক্রিয় কর্মী | Active staff |  |
| `staff.noneActive` | সক্রিয় কোনো কর্মী নেই। | No active staff. |  |
| `staff.phoneTail` | ফোন …{tail} | phone …{tail} |  |
| `staff.suspended` | {name} স্থগিত। তাঁর চলমান সেশনও বন্ধ। | {name} is suspended, and any session of theirs has ended. |  |

## role

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `role.patient` | রোগী | Patient |  |
| `role.caregiver` | পরিচর্যাকারী | Caregiver |  |
| `role.doctor` | ডাক্তার | Doctor |  |
| `role.verifier` | যাচাইকারী | Verifier |  |
| `role.clinical_reviewer` | ক্লিনিক্যাল রিভিউয়ার | Clinical reviewer |  |
| `role.admin` | অ্যাডমিন | Admin |  |

## met

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `met.refresh` | আবার পড়ুন | Read again |  |
| `met.at` | পড়া হয়েছে {at} | Read {at} |  |
| `met.leaseAlert` | মেয়াদ পেরোনো লিজ: {n}টি। এক্সট্র্যাকশন ওয়ার্কার পরীক্ষা করুন। | Expired leases: {n} (D13 alert: more than 0). Check the extraction worker. |  |
| `met.documents` | অবস্থা অনুযায়ী নথি | Documents by status |  |
| `met.worker` | ওয়ার্কার | Worker |  |
| `met.due` | চালানোর অপেক্ষায় | Due |  |
| `met.in_flight` | চলছে | In progress |  |
| `met.lease_expired` | মেয়াদ পেরোনো লিজ | Expired leases |  |
| `met.waiting_backoff` | পরের চেষ্টার অপেক্ষায় | Waiting for the next try |  |
| `met.failed` | ব্যর্থ | Failed |  |
| `met.failed_retryable` | ব্যর্থ, আবার চেষ্টা করা যায় | Failed, can retry |  |
| `met.failed_permanent` | ব্যর্থ, স্থায়ী ত্রুটি | Failed, permanent error |  |
| `met.failed_budget_exhausted` | ব্যর্থ, সব চেষ্টা শেষ | Failed, all tries used |  |
| `met.failed_no_retry_last_hour` | গত এক ঘণ্টায় আর চেষ্টা নয় এমন ব্যর্থতা | No-retry failures in the last hour |  |
| `met.due_over_15_minutes` | পনেরো মিনিটের বেশি অপেক্ষায় | Waiting over 15 minutes |  |
| `met.attempts_open_runs` | চলমান চেষ্টা | Attempts in open runs |  |
| `met.ocr_executions_total` | মোট OCR চালানো | OCR runs in total |  |
| `met.ai` | বাইরের AI সেবা | Outside AI services |  |
| `met.aiNote` | যে ক্রমে ডাকা হয় সেই ক্রমে। অবস্থা দেখানো হয় শেষ আসল ডাকের ফল থেকে, key বসানো থাকা থেকে নয়। বিনামূল্যের সীমা কত বাকি, সেবাগুলো তা একভাবে জানায় না। | In the order they are asked. The state comes from the last real call, not from having a key. The services do not tell in one common way how much of the free limit is left. |  |
| `met.ai.no_key` | key নেই | No key |  |
| `met.ai.untested` | key আছে, এখনো পরীক্ষা হয়নি | Key set, not tested yet |  |
| `met.ai.working` | শেষ ডাকে কাজ করেছে | Worked on the last call |  |
| `met.ai.rate_limited` | সীমা শেষ, পরে আবার | Limit reached, later again |  |
| `met.ai.refused` | সেবাটি ফিরিয়ে দিয়েছে | Refused by the service |  |
| `met.ai.failing` | শেষ ডাকে কাজ করেনি | Failed on the last call |  |
| `met.ai.model` | মডেল | Model |  |
| `met.ai.lastSuccess` | শেষ সফল পড়া | Last successful reading |  |
| `met.ai.never` | একবারও না | Never |  |
| `met.ai.lastError` | শেষ ত্রুটি | Last error |  |
| `met.ai.calls` | গত ২৪ ঘণ্টার ডাক | Calls in the last 24 hours |  |
| `met.ai.callsOf` | {n}টি, ব্যর্থ {failed}টি | {n}, {failed} failed |  |
| `met.ai.time` | গড় সময় | Average time |  |
| `met.ai.seconds` | {n} সেকেন্ড | {n} seconds |  |

## qr

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `qr.title` | রোগীকে এই QR স্ক্যান করতে বলুন | Ask the patient to scan this QR |  |
| `qr.note` | রোগী ফোনের ক্যামেরা দিয়ে স্ক্যান করে নিজের অ্যাপে অনুমতি দেবেন। এটি একবারই চলবে। | The patient scans it with their phone camera and approves in their own app. It works once. |  |
| `qr.left` | বাকি সময়: {time} | Time left: {time} |  |
| `qr.alt` | এই সম্মতি অনুরোধের QR কোড | QR code for this consent request |  |
| `qr.codeNote` | ফোনে স্ক্যান না হলে রোগী অ্যাপের সম্মতি পাতায় এই কোডটি লিখবেন: | If the phone can't scan, the patient types this code on the Consent page of their app: |  |
| `qr.waiting` | রোগীর উত্তরের অপেক্ষায়… | Waiting for the patient… |  |
| `qr.declined` | রোগী রাজি হননি। রেকর্ড খোলা হবে না। | The patient declined. The record stays closed. |  |
| `qr.expired` | QR-এর মেয়াদ শেষ। দরকার হলে নতুন অনুরোধ পাঠান। | The QR has expired. Send a new request if you still need it. |  |

## pqr

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `pqr.title` | ডাক্তারের অনুরোধ | Doctor's request |  |
| `pqr.asks` | {name} আপনার রেকর্ড দেখতে চান। | {name} wants to see your record. |  |
| `pqr.hours` | আপনি আগে বন্ধ না করলে প্রবেশ থাকবে {hours} ঘণ্টা। | Access lasts {hours} hours unless you stop it sooner. |  |
| `pqr.only` | শুধু তখনই অনুমতি দিন, যখন ডাক্তার আপনার সামনে আছেন এবং নামটি তাঁরই। | Allow only if the doctor is with you and this is their name. |  |
| `pqr.approved` | অনুমতি দেওয়া হয়েছে। সম্মতি পাতায় যেকোনো সময় বন্ধ করতে পারবেন। | Access allowed. You can stop it at any time on the Consent page. |  |
| `pqr.declined` | আপনি রাজি হননি। কিছুই শেয়ার হয়নি। | You declined. Nothing was shared. |  |
| `pqr.closed` | এই অনুরোধটি আর খোলা নেই। মেয়াদ শেষ হয়ে থাকতে পারে বা আগেই ব্যবহার হয়েছে। দরকার হলে ডাক্তারকে নতুন অনুরোধ পাঠাতে বলুন। | This request is no longer open. It may have expired or been used. Ask the doctor for a new one if needed. |  |
| `pqr.toConsent` | সম্মতি পাতায় যান | Go to Consent |  |
| `pqr.enterTitle` | ডাক্তারের QR অনুরোধ | A doctor's QR request |  |
| `pqr.code` | ডাক্তারের পর্দায় দেখানো কোড | Code shown on the doctor's screen |  |
| `pqr.codeHint` | QR স্ক্যান করতে না পারলে কোডটি এখানে লিখুন। | Type it here if you can't scan the QR. |  |
| `pqr.open` | অনুরোধ খুলুন | Open request |  |

## th

| Key | Bangla | English (source meaning) | Review |
|---|---|---|---|
| `th.note` | ডিফল্ট মান আসে ক্লিনিক্যাল রিভিউয়ারের অনুমোদিত নিয়ম থেকে। আপনার পরিবর্তন শুধু এই রোগীর জন্য; প্রতিটি পরিবর্তন নতুন সংস্করণ, অডিটে লেখা থাকে। | Defaults come from the clinical reviewer's approved rules. Your change applies to this patient only; every change is a new, audited version. |  |
| `th.version` | সংস্করণ {v} | Version {v} |  |
| `th.changed` | সর্বশেষ পরিবর্তন: {name}, {date} | Last changed by {name}, {date} |  |
| `th.unchanged` | এখনো কোনো পরিবর্তন হয়নি। | No changes yet. |  |
| `th.default` | ডিফল্ট: {value} | Default: {value} |  |
| `th.defaultPending` | ডিফল্ট: রিভিউয়ার-অনুমোদন বাকি | Default: REVIEWER-PENDING |  |
| `th.override` | এই রোগীর জন্য সীমা ({unit}) | Limit for this patient ({unit}) |  |
| `th.hint` | খালি রাখলে ডিফল্ট চলবে। | Leave empty to use the default. |  |
| `th.bad` | একটি সংখ্যা লিখুন, অথবা ডিফল্টের জন্য খালি রাখুন। | Enter a number, or leave it empty for the default. |  |
| `th.save` | সীমা সংরক্ষণ করুন | Save thresholds |  |
| `th.saved` | সংরক্ষিত হয়েছে, সংস্করণ {v}। | Saved as version {v}. |  |
| `th.reload` | আবার লোড করুন | Reload |  |
| `th.noRules` | এখনো কোনো অনুমোদিত সীমার নিয়ম নেই। ক্লিনিক্যাল রিভিউয়ার নিয়ম অনুমোদন করলে এখানে ঘর দেখা যাবে। | No approved threshold rules yet. Fields appear here once the clinical reviewer approves a rule. |  |
