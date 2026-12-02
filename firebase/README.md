# Klorix Panel — Firebase Setup & Firestore Rules Guide (`klorix-panel`)

হ্যাঁ, আপনার **`klorix-panel`** Firebase প্রজেক্টে অবশ্যই Firestore Security Rules আপডেট করতে হবে। তা না হলে:
- **Production Mode**-এ থাকলে কোনো ইউজার রেজিস্টার বা অর্ডার করতে পারবে না (`Permission Denied` দেখাবে)।
- **Test Mode**-এ থাকলে ৩০ দিন পর ডেটাবেস বন্ধ হয়ে যাবে এবং এর আগে যে কেউ আপনার SMM Provider API Key বা নিজের USD ব্যালেন্স বদলে ফেলতে পারবে।

---

## ১. কোথায় এবং কীভাবে Firestore Rules আপডেট করবেন?

1. [Firebase Console](https://console.firebase.google.com/)-এ গিয়ে আপনার **`klorix-panel`** প্রজেক্টটি ওপেন করুন।
2. বাম পাশের মেনু থেকে **Build → Firestore Database** সিলেক্ট করুন (ডাটাবেস তৈরি না করা থাকলে **Create database** ক্লিক করে তৈরি করুন)।
3. ওপরের ট্যাব থেকে **Rules** ট্যাবে ক্লিক করুন।
4. এডিটরের ভেতরে থাকা পুরোনো সব লেখা মুছে ফেলুন।
5. এই ফোল্ডারের `firebase/firestore.rules` ফাইলের সম্পূর্ণ কোড কপি করে সেখানে **Paste** করুন।
6. ওপরের **Publish** বাটনে ক্লিক করুন।

*(বিকল্পভাবে Firebase CLI ব্যবহার করলে এই `firebase/` ফোল্ডার থেকে `firebase deploy --only firestore:rules --project klorix-panel` রান করলেও রুলস আপডেট হয়ে যাবে।)*

---

## ২. Authentication সেটআপ চেকলিস্ট

1. বাম পাশের মেনু থেকে **Build → Authentication → Get started** ক্লিক করুন।
2. **Sign-in method** ট্যাবে গিয়ে চালু করুন:
   - **Email/Password** → Enable → Save
   - **Google** → Enable → Support Email সিলেক্ট → Save
3. **Settings → Authorized domains** ট্যাবে গিয়ে আপনার **Vercel ডোমেইন** (যেমন `klorix-panel.vercel.app`) এবং কাস্টম ডোমেইন থাকলে তা **Add domain** করুন।

---

## ৩. এই Rules-এ কী কী সুরক্ষা দেওয়া আছে?

- **First-User Admin Lock (`settings/system` + `admins/{uid}`):** একদম প্রথম যে ইমেইল দিয়ে অ্যাকাউন্ট খুলবেন, শুধু সেই প্রথম ইউজারই Admin হতে পারবে। পরের কেউ নিজেকে Admin বানাতে পারবে না।
- **API Key Protection (`settings/provider`):** আপনার SMMGen API Key শুধু Admin পড়তে ও এডিট করতে পারবে—সাধারণ কোনো ইউজার কখনোই দেখতে পারবে না।
- **Wallet Balance Safety (`users/{uid}`):** সাধারণ ইউজাররা কখনোই নিজের USD ব্যালেন্স বাড়াতে পারবে না; শুধু অর্ডার দিলে ব্যালেন্স কমবে, আর bKash/Nagad ডিপোজিট **Admin Approve** করলেই কেবল ব্যালেন্স বাড়বে।
- **Private Orders & Deposits (`orders`, `deposits`):** প্রতিটি ইউজার শুধু নিজের অর্ডার ও নিজের ডিপোজিট দেখতে পারবে; Admin সবার ডেটা দেখতে ও ম্যানেজ করতে পারবে।
- **Reseller API Keys (`apiKeys/{apiKey}`):** প্রতিটি ইউজার শুধু নিজের ৪০-অক্ষরের Reseller API Key তৈরি বা রিজেনারেট করতে পারবে; অন্য কারো API Key দেখতে বা বদলাতে পারবে না।

---

## ৪. Vercel-এ ডিপ্লয়মেন্ট (কোনো Environment Variable লাগবে না!)

- এই প্রজেক্টে কোনো `.env` ফাইল বা Vercel Environment Variable সেট করার দরকার নেই।
- `klorix-panel`-এর Firebase কনফিগ সরাসরি ফ্রন্টএন্ডে যুক্ত করা আছে।
- আপনার SMM Provider API URL (`https://my.smmgen.com/api/v2`) এবং API Key সরাসরি **Admin → Provider & Sync** পেজ থেকে সেভ ও আপডেট করতে পারবেন (Firestore-এর `settings/provider`-এ সুরক্ষিতভাবে সংরক্ষিত থাকে এবং `/api/smm-proxy` দিয়ে কাজ করে)।

