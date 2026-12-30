# برش · Boresh

**یک برش دقیق، هر روز** — بازی سه‌بعدی برش دقیق، فارسی و انگلیسی، با چندنفره‌ی زنده‌ی بدون سرور.
**One perfect cut, every day** — a 3D precision‑slicing game in Persian & English with serverless live multiplayer.

▶️ **بازی کن / Play:** http://www.maboox.com/boresh-perfect-cut/

<p align="center">
  <img src="docs/boresh-1.jpg" alt="boresh-1" width="260">
  <img src="docs/boresh-2.jpg" alt="boresh-2" width="520">
</p>

---

## فارسی

جسم سه‌بعدی را بچرخان، یک خط صاف از رویش بکش و دقیقاً همان سهمی را که خواسته شده (نصف، یک‌سوم، یک‌چهارم، ۴۰٪ و…) جدا کن. حجم واقعی دو تکه به‌صورت دقیق محاسبه می‌شود.

**حالت‌ها**
- **چالش امروز:** هر روز ۳ برش تازه، برای همه‌ی دنیا یکسان. امتیاز، ستاره، روزهای پیاپی و اشتراک‌گذاری نتیجه.
- **تمرین آزاد:** برش‌های بی‌پایان با جسم و هدف تصادفی.
- **میدان زنده:** همه‌ی کسانی که همین الان در سایت هستند هم‌زمان یک جسم را می‌برند (دورهای ۲۵ ثانیه‌ای)، جدول امتیاز زنده، و در پایان هر دور برش بقیه را روی جسم می‌بینی.
- **اتاق خصوصی:** یک کد بساز و لینک را برای دوستانت بفرست.

**ویژگی‌ها:** ۲۰ جسم سه‌بعدی (گلابی، دونات، کروسان، پنیر سوراخ‌دار، مهره‌ی شطرنج، قارچ…)، محاسبه‌ی دقیق حجم حتی با سوراخ و چند بخش، دید شیشه‌ای برای دیدن داخل جسم، ترازوی متحرک نتیجه، صداهای ساخته‌شده با Web Audio، نمایش افراد آنلاین و امتیاز امروزشان، پشتیبانی کامل از راست‌به‌چپ، موبایل و کیبورد.

**چندنفره بدون سرور:** مرورگرها مستقیم با WebRTC به هم وصل می‌شوند و فقط برای پیدا کردن هم از رله‌های عمومی Nostr استفاده می‌کنند (کتابخانه‌ی [Trystero](https://github.com/dmotz/trystero)). همگام‌سازی دورها با ساعت است، پس به میزبان نیازی نیست.

**کلیدها:** `K` چاقو · `R` چرخاندن · `فاصله` جابه‌جایی ابزار · `Enter` برش / بعدی

## English

Turn the 3D object, draw one straight line across it, and cut off exactly the share you're asked for — a half, a third, a quarter, 40%… The real volume of both pieces is computed exactly.

**Modes:** Today's cut (3 daily cuts, same worldwide, stars, streaks, share) · Practice (endless) · **Live arena** (everyone on the site cuts the same object at the same time in 25‑second rounds, live leaderboard, see everyone's cut lines at the reveal) · Private rooms (share a code/link).

**Tech:** plain static site (no build step) — three.js, exact plane slicing of closed meshes with signed‑tetrahedron volumes and triangulated caps, WebRTC P2P via Trystero over public Nostr relays, clock‑synchronised rounds (no host, no server). All dependencies are vendored in `vendor/` so it works without third‑party CDNs.

### Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Inspired by [PerfectCut](https://perfectcut.xyz/).
