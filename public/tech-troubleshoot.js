/* Deluxe Technician — Breakdown Troubleshooting Guide
 * Point-to-point engine/generator fault guide, split Mechanical / Electrical.
 * Four languages: English · हिंदी · اردو (RTL) · தமிழ்.
 * Exposes window.DeluxeTroubleshoot.open(screenEl, onBack).
 */
(function () {
  if (window.DeluxeTroubleshoot) return;

  // t(en, hi, ur, ta) -> four-language object
  function t(en, hi, ur, ta) { return { en: en, hi: hi, ur: ur, ta: ta }; }

  var DATA = [
    // ================= MECHANICAL =================
    { cat: 'mech', ic: '🔌', crit: true,
      s: t('Engine will NOT crank (starter does not turn)',
            'इंजन क्रैंक नहीं होता (स्टार्टर नहीं घूमता)',
            'انجن کرینک نہیں ہوتا (اسٹارٹر نہیں گھومتا)',
            'இன்ஜின் க்ரேங்க் ஆகவில்லை (ஸ்டார்ட்டர் சுழலவில்லை)'),
      c: [ t('Dead or low battery', 'बैटरी डाउन या कमजोर', 'بیٹری ڈاؤن یا کمزور', 'பேட்டரி டவுன் / சார்ஜ் குறைவு'),
           t('Loose / corroded battery terminals', 'बैटरी टर्मिनल ढीले या जंग लगे', 'بیٹری ٹرمینل ڈھیلے یا زنگ آلود', 'பேட்டரி டெர்மினல் லூஸ் / துரு'),
           t('Emergency STOP button pressed', 'इमरजेंसी स्टॉप दबा हुआ है', 'ایمرجنسی اسٹاپ دبا ہوا ہے', 'எமர்ஜென்சி ஸ்டாப் அழுத்தப்பட்டுள்ளது'),
           t('Faulty starter motor', 'स्टार्टर मोटर खराब', 'اسٹارٹر موٹر خراب', 'ஸ்டார்ட்டர் மோட்டார் பழுது') ],
      st: [ t('Release the emergency stop (turn / pull out).', 'इमरजेंसी स्टॉप छोड़ो (घुमा/खींच कर).', 'ایمرجنسی اسٹاپ چھوڑیں (گھما/کھینچ کر).', 'எமர்ஜென்சி ஸ்டாப்பை விடுவிக்கவும் (சுழற்றி/இழுத்து).'),
            t('Check battery voltage — must be above 12 V.', 'बैटरी वोल्टेज देखो — 12V से ऊपर होना चाहिए.', 'بیٹری وولٹیج دیکھیں — 12V سے اوپر ہونا چاہیے.', 'பேட்டரி வோல்ட்டேஜ் பார்க்கவும் — 12V க்கு மேல் இருக்க வேண்டும்.'),
            t('Clean & tighten both battery terminals.', 'दोनों टर्मिनल साफ करके कसो.', 'دونوں ٹرمینل صاف کر کے کسیں.', 'இரண்டு டெர்மினலையும் சுத்தம் செய்து இறுக்கவும்.'),
            t('Battery OK but no crank → check starter & solenoid.', 'बैटरी ठीक पर क्रैंक नहीं — स्टार्टर/सोलेनॉइड देखो.', 'بیٹری ٹھیک پر کرینک نہیں — اسٹارٹر/سولینائیڈ دیکھیں.', 'பேட்டரி சரி ஆனா க்ரேங்க் இல்லை — ஸ்டார்ட்டர்/சொலினாய்டு பார்க்கவும்.') ] },

    { cat: 'mech', ic: '⛽',
      s: t('Engine CRANKS but will not start',
            'इंजन क्रैंक होता है पर स्टार्ट नहीं होता',
            'انجن کرینک ہوتا ہے پر اسٹارٹ نہیں ہوتا',
            'இன்ஜின் க்ரேங்க் ஆகுது ஆனா ஸ்டார்ட் ஆகவில்லை'),
      c: [ t('No fuel / air lock in fuel line', 'डीजल नहीं / फ्यूल लाइन में हवा', 'ڈیزل نہیں / فیول لائن میں ہوا', 'டீசல் இல்லை / ஃபியூல் லைனில் காற்று'),
           t('Clogged fuel filter', 'फ्यूल फिल्टर जाम', 'فیول فلٹر جام', 'ஃபியூல் ஃபில்டர் அடைப்பு'),
           t('Fuel solenoid not working', 'फ्यूल सोलेनॉइड काम नहीं कर रहा', 'فیول سولینائیڈ کام نہیں کر رہا', 'ஃபியூல் சொலினாய்டு வேலை செய்யவில்லை'),
           t('Water in fuel', 'डीजल में पानी', 'ڈیزل میں پانی', 'டீசலில் தண்ணீர்') ],
      st: [ t('Check fuel level in the tank.', 'टैंक में डीजल देखो.', 'ٹینک میں ڈیزل دیکھیں.', 'டேங்கில் டீசல் அளவு பார்க்கவும்.'),
            t('Bleed air from the fuel system.', 'फ्यूल सिस्टम से हवा निकालो (ब्लीड).', 'فیول سسٹم سے ہوا نکالیں (بلیڈ).', 'ஃபியூல் சிஸ்டத்தில் இருந்து காற்றை நீக்கவும் (ப்ளீட்).'),
            t('Drain water trap; replace fuel filter if dirty.', 'वाटर ट्रैप खाली करो; फिल्टर गंदा हो तो बदलो.', 'واٹر ٹریپ خالی کریں؛ فلٹر گندا ہو تو بدلیں.', 'வாட்டர் ட்ராப்பை காலி செய்யவும்; ஃபில்டர் அழுக்காக இருந்தால் மாற்றவும்.'),
            t('Listen for solenoid "click" on start — else check wiring.', 'स्टार्ट पर सोलेनॉइड की "क्लिक" सुनो — नहीं तो वायरिंग देखो.', 'اسٹارٹ پر سولینائیڈ کی "کلک" سنیں — ورنہ وائرنگ دیکھیں.', 'ஸ்டார்ட்டில் சொலினாய்டு "க்ளிக்" ஒலி கேட்கவும் — இல்லையெனில் வயரிங் பார்க்கவும்.') ] },

    { cat: 'mech', ic: '🔁',
      s: t('Engine STARTS then STOPS',
            'इंजन स्टार्ट होकर बंद हो जाता है',
            'انجن اسٹارٹ ہو کر بند ہو جاتا ہے',
            'இன்ஜின் ஸ்டார்ட் ஆகி நின்றுவிடுகிறது'),
      c: [ t('Low oil pressure shutdown', 'लो ऑयल प्रेशर शटडाउन', 'لو آئل پریشر شٹ ڈاؤن', 'லோ ஆயில் பிரஷர் ஷட்டவுன்'),
           t('High temperature shutdown', 'हाई टेम्परेचर शटडाउन', 'ہائی ٹمپریچر شٹ ڈاؤن', 'ஹை டெம்பரேச்சர் ஷட்டவுன்'),
           t('Fuel starvation / air in fuel', 'फ्यूल की कमी / हवा', 'فیول کی کمی / ہوا', 'ஃபியூல் குறைவு / காற்று'),
           t('Faulty sensor', 'सेंसर खराब', 'سینسر خراب', 'சென்சார் பழுது') ],
      st: [ t('Read the fault message on the controller FIRST.', 'पहले कंट्रोलर पर फॉल्ट मैसेज पढ़ो.', 'پہلے کنٹرولر پر فالٹ میسج پڑھیں.', 'முதலில் கன்ட்ரோலரில் ஃபால்ட் மெசேஜ் படிக்கவும்.'),
            t('Check engine OIL level and COOLANT level.', 'इंजन ऑयल और कूलेंट लेवल देखो.', 'انجن آئل اور کولنٹ لیول دیکھیں.', 'இன்ஜின் ஆயில் மற்றும் கூலண்ட் அளவு பார்க்கவும்.'),
            t('Bleed fuel; drain water trap.', 'फ्यूल ब्लीड करो; वाटर ट्रैप खाली करो.', 'فیول بلیڈ کریں؛ واٹر ٹریپ خالی کریں.', 'ஃபியூலை ப்ளீட் செய்யவும்; வாட்டர் ட்ராப் காலி செய்யவும்.'),
            t('No cause found → note the fault code & call office.', 'कारण न मिले तो फॉल्ट कोड नोट करके ऑफिस को बताओ.', 'وجہ نہ ملے تو فالٹ کوڈ نوٹ کر کے آفس کو بتائیں.', 'காரணம் தெரியவில்லை என்றால் ஃபால்ட் கோடை குறித்து ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '🛢️', crit: true,
      s: t('LOW OIL PRESSURE warning / shutdown',
            'लो ऑयल प्रेशर वॉर्निंग / शटडाउन',
            'لو آئل پریشر وارننگ / شٹ ڈاؤن',
            'லோ ஆயில் பிரஷர் எச்சரிக்கை / ஷட்டவுன்'),
      c: [ t('Low engine oil level', 'इंजन ऑयल कम', 'انجن آئل کم', 'இன்ஜின் ஆயில் குறைவு'),
           t('Oil leak', 'ऑयल लीक', 'آئل لیک', 'ஆயில் லீக்'),
           t('Blocked oil filter', 'ऑयल फिल्टर जाम', 'آئل فلٹر جام', 'ஆயில் ஃபில்டர் அடைப்பு'),
           t('Faulty oil pressure sensor', 'ऑयल प्रेशर सेंसर खराब', 'آئل پریشر سینسر خراب', 'ஆயில் பிரஷர் சென்சார் பழுது') ],
      st: [ t('STOP the engine immediately — do not run it.', 'इंजन तुरंत बंद करो — मत चलाओ.', 'انجن فوراً بند کریں — مت چلائیں.', 'இன்ஜினை உடனே நிறுத்தவும் — ஓட்ட வேண்டாம்.'),
            t('Check oil level with dipstick; top up correct grade.', 'डिपस्टिक से ऑयल देखो; सही ग्रेड ऑयल डालो.', 'ڈپ اسٹک سے آئل دیکھیں؛ صحیح گریڈ آئل ڈالیں.', 'டிப்ஸ்டிக் மூலம் ஆயில் பார்த்து, சரியான கிரேடு ஆயில் நிரப்பவும்.'),
            t('Check under the engine for oil leaks.', 'इंजन के नीचे लीक देखो.', 'انجن کے نیچے لیک دیکھیں.', 'இன்ஜினுக்கு கீழே லீக் பார்க்கவும்.'),
            t('Replace oil filter if due; recheck pressure.', 'फिल्टर ड्यू हो तो बदलो; दुबारा प्रेशर देखो.', 'فلٹر ڈیو ہو تو بدلیں؛ دوبارہ پریشر دیکھیں.', 'ஃபில்டர் டியூ என்றால் மாற்றி, மீண்டும் பிரஷர் பார்க்கவும்.') ] },

    { cat: 'mech', ic: '🌡️', crit: true,
      s: t('HIGH TEMPERATURE / overheating',
            'हाई टेम्परेचर / ओवरहीटिंग',
            'ہائی ٹمپریچر / اوور ہیٹنگ',
            'ஹை டெம்பரேச்சர் / அதிக வெப்பம்'),
      c: [ t('Low coolant / water', 'कूलेंट/पानी कम', 'کولنٹ/پانی کم', 'கூலண்ட்/தண்ணீர் குறைவு'),
           t('Blocked / dirty radiator', 'रेडिएटर जाम/गंदा', 'ریڈی ایٹر جام/گندا', 'ரேடியேட்டர் அடைப்பு/அழுக்கு'),
           t('Broken or loose fan belt', 'फैन बेल्ट टूटी/ढीली', 'فین بیلٹ ٹوٹی/ڈھیلی', 'ஃபேன் பெல்ட் அறுந்து/லூஸ்'),
           t('Air flow blocked around genset', 'जेनसेट के चारों ओर हवा रुकी', 'جنسیٹ کے چاروں طرف ہوا رکی', 'ஜென்செட் சுற்றி காற்றோட்டம் தடை') ],
      st: [ t('Let it cool — do NOT open the radiator cap when hot.', 'ठंडा होने दो — गरम में रेडिएटर कैप मत खोलो.', 'ٹھنڈا ہونے دیں — گرم میں ریڈی ایٹر کیپ مت کھولیں.', 'ஆறவிடவும் — சூடாக இருக்கும்போது ரேடியேட்டர் கேப் திறக்க வேண்டாம்.'),
            t('Check & top up the coolant level.', 'कूलेंट लेवल देखो व भरो.', 'کولنٹ لیول دیکھیں اور بھریں.', 'கூலண்ட் அளவு பார்த்து நிரப்பவும்.'),
            t('Clean radiator fins; check fan belt tension.', 'रेडिएटर साफ करो; बेल्ट टेंशन देखो.', 'ریڈی ایٹر صاف کریں؛ بیلٹ ٹینشن دیکھیں.', 'ரேடியேட்டரை சுத்தம் செய்யவும்; பெல்ட் டென்ஷன் பார்க்கவும்.'),
            t('Make sure louvers / doors are open for air flow.', 'हवा के लिए लूवर/दरवाजे खुले रखो.', 'ہوا کے لیے لوور/دروازے کھلے رکھیں.', 'காற்றோட்டத்திற்கு லூவர்/கதவுகள் திறந்திருக்க வேண்டும்.') ] },

    { cat: 'mech', ic: '💨',
      s: t('BLACK smoke from exhaust',
            'एग्जॉस्ट से काला धुआं',
            'ایگزاسٹ سے کالا دھواں',
            'எக்ஸாஸ்ட்டில் இருந்து கருப்பு புகை'),
      c: [ t('Overload (too much load)', 'ओवरलोड (ज्यादा लोड)', 'اوورلوڈ (زیادہ لوڈ)', 'ஓவர்லோடு (அதிக லோடு)'),
           t('Clogged air filter', 'एयर फिल्टर जाम', 'ایئر فلٹر جام', 'ஏர் ஃபில்டர் அடைப்பு'),
           t('Bad injectors / over-fuelling', 'इंजेक्टर खराब / ज्यादा फ्यूल', 'انجیکٹر خراب / زیادہ فیول', 'இன்ஜெக்டர் பழுது / அதிக ஃபியூல்') ],
      st: [ t('Reduce the load; check against kVA rating.', 'लोड कम करो; kVA रेटिंग से मिलाओ.', 'لوڈ کم کریں؛ kVA ریٹنگ سے ملائیں.', 'லோடை குறைக்கவும்; kVA ரேட்டிங்குடன் சரிபார்க்கவும்.'),
            t('Replace / clean the air filter.', 'एयर फिल्टर बदलो/साफ करो.', 'ایئر فلٹر بدلیں/صاف کریں.', 'ஏர் ஃபில்டரை மாற்றவும்/சுத்தம் செய்யவும்.'),
            t('Still smoking → check injectors (workshop).', 'फिर भी धुआं — इंजेक्टर चेक (वर्कशॉप).', 'پھر بھی دھواں — انجیکٹر چیک (ورکشاپ).', 'இன்னும் புகை என்றால் — இன்ஜெக்டர் பார்க்கவும் (வொர்க்ஷாப்).') ] },

    { cat: 'mech', ic: '☁️',
      s: t('WHITE / BLUE smoke',
            'सफेद / नीला धुआं',
            'سفید / نیلا دھواں',
            'வெள்ளை / நீல புகை'),
      c: [ t('Running on too LOW load (wet stacking)', 'बहुत कम लोड पर चलना (वेट स्टैकिंग)', 'بہت کم لوڈ پر چلنا (ویٹ اسٹیکنگ)', 'மிகக் குறைந்த லோடில் ஓடுதல் (வெட் ஸ்டாக்கிங்)'),
           t('Water in fuel / coolant leak into cylinder', 'फ्यूल में पानी / कूलेंट लीक', 'فیول میں پانی / کولنٹ لیک', 'ஃபியூலில் தண்ணீர் / கூலண்ட் லீக்'),
           t('Worn rings — burning engine oil', 'रिंग घिसी — ऑयल जल रहा', 'رنگ گھسی — آئل جل رہا', 'ரிங் தேய்வு — ஆயில் எரிகிறது') ],
      st: [ t('Apply proper load — at least 35% of rating.', 'सही लोड दो — रेटिंग का कम से कम 35%.', 'صحیح لوڈ دیں — ریٹنگ کا کم از کم 35%.', 'சரியான லோடு கொடுக்கவும் — ரேட்டிங்கில் குறைந்தது 35%.'),
            t('White smoke + load OK → check for water in fuel.', 'सफेद धुआं + लोड ठीक → फ्यूल में पानी देखो.', 'سفید دھواں + لوڈ ٹھیک → فیول میں پانی دیکھیں.', 'வெள்ளை புகை + லோடு சரி → ஃபியூலில் தண்ணீர் பார்க்கவும்.'),
            t('Blue smoke → oil burning; note oil usage, call office.', 'नीला धुआं → ऑयल जल रहा; ऑफिस को बताओ.', 'نیلا دھواں → آئل جل رہا؛ آفس کو بتائیں.', 'நீல புகை → ஆயில் எரிகிறது; ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '💧',
      s: t('FUEL / OIL / WATER leak',
            'फ्यूल / ऑयल / पानी लीक',
            'فیول / آئل / پانی لیک',
            'ஃபியூல் / ஆயில் / தண்ணீர் லீக்'),
      c: [ t('Loose fitting or clamp', 'फिटिंग/क्लैंप ढीली', 'فٹنگ/کلیمپ ڈھیلی', 'ஃபிட்டிங்/கிளாம்ப் லூஸ்'),
           t('Cracked pipe / hose', 'पाइप/होज फटा', 'پائپ/ہوز پھٹا', 'பைப்/ஹோஸ் வெடிப்பு'),
           t('Filter seal or gasket', 'फिल्टर सील/गैसकेट', 'فلٹر سیل/گیسکٹ', 'ஃபில்டர் சீல்/காஸ்கெட்') ],
      st: [ t('Find the exact leak point & wipe clean to confirm.', 'लीक का ठीक पॉइंट ढूंढो, पोंछ कर पक्का करो.', 'لیک کا صحیح پوائنٹ ڈھونڈیں، پونچھ کر پکا کریں.', 'லீக் இடத்தை சரியாக கண்டறிந்து, துடைத்து உறுதி செய்யவும்.'),
            t('Tighten the fitting / replace the seal or hose.', 'फिटिंग कसो / सील या होज बदलो.', 'فٹنگ کسیں / سیل یا ہوز بدلیں.', 'ஃபிட்டிங் இறுக்கவும் / சீல் அல்லது ஹோஸ் மாற்றவும்.'),
            t('Clean spill; put a drip tray; never leave diesel on the floor.', 'स्पिल साफ करो; ड्रिप ट्रे लगाओ.', 'اسپل صاف کریں؛ ڈرپ ٹرے لگائیں.', 'சிந்தியதை சுத்தம் செய்யவும்; ட்ரிப் ட்ரே வைக்கவும்.') ] },

    { cat: 'mech', ic: '📳',
      s: t('Excessive VIBRATION or noise',
            'ज्यादा वाइब्रेशन या आवाज',
            'زیادہ وائبریشن یا آواز',
            'அதிக அதிர்வு அல்லது சத்தம்'),
      c: [ t('Loose anti-vibration mounts / bolts', 'एंटी-वाइब्रेशन माउंट/बोल्ट ढीले', 'اینٹی وائبریشن ماؤنٹ/بولٹ ڈھیلے', 'ஆன்டி-வைப்ரேஷன் மவுண்ட்/போல்ட் லூஸ்'),
           t('Worn bearing / alignment', 'बेयरिंग घिसा / अलाइनमेंट', 'بیئرنگ گھسا / الائنمنٹ', 'பேரிங் தேய்வு / அலைன்மெண்ட்'),
           t('Uneven foundation / base', 'असमान जमीन/बेस', 'ناہموار زمین/بیس', 'சமமற்ற தரை/பேஸ்') ],
      st: [ t('Check & tighten all mounting bolts.', 'सभी माउंटिंग बोल्ट चेक करके कसो.', 'تمام ماؤنٹنگ بولٹ چیک کر کے کسیں.', 'அனைத்து மவுண்டிங் போல்ட்களையும் பார்த்து இறுக்கவும்.'),
            t('Check the anti-vibration pads.', 'एंटी-वाइब्रेशन पैड देखो.', 'اینٹی وائبریشن پیڈ دیکھیں.', 'ஆன்டி-வைப்ரேஷன் பேட் பார்க்கவும்.'),
            t('Bearing noise → stop & call office/workshop.', 'बेयरिंग की आवाज — बंद करके ऑफिस बताओ.', 'بیئرنگ کی آواز — بند کر کے آفس بتائیں.', 'பேரிங் சத்தம் என்றால் — நிறுத்தி ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '🎚️',
      s: t('Engine HUNTING / surging (rpm goes up & down)',
            'इंजन हंटिंग / सर्जिंग (rpm ऊपर-नीचे)',
            'انجن ہنٹنگ / سرجنگ (rpm اوپر نیچے)',
            'இன்ஜின் ஹண்ட்டிங் / சர்ஜிங் (rpm ஏற்ற-இறக்கம்)'),
      c: [ t('Air in fuel line', 'फ्यूल लाइन में हवा', 'فیول لائن میں ہوا', 'ஃபியூல் லைனில் காற்று'),
           t('Dirty / choked fuel filter', 'फ्यूल फिल्टर गंदा/चोक', 'فیول فلٹر گندا/چوک', 'ஃபியூல் ஃபில்டர் அழுக்கு/அடைப்பு'),
           t('Governor / actuator fault', 'गवर्नर/एक्चुएटर खराब', 'گورنر/ایکچویٹر خراب', 'கவர்னர்/ஆக்சுவேட்டர் பழுது') ],
      st: [ t('Bleed air from the fuel system.', 'फ्यूल सिस्टम से हवा निकालो.', 'فیول سسٹم سے ہوا نکالیں.', 'ஃபியூல் சிஸ்டத்தில் இருந்து காற்றை நீக்கவும்.'),
            t('Replace the fuel filter; drain water trap.', 'फ्यूल फिल्टर बदलो; वाटर ट्रैप खाली करो.', 'فیول فلٹر بدلیں؛ واٹر ٹریپ خالی کریں.', 'ஃபியூல் ஃபில்டரை மாற்றவும்; வாட்டர் ட்ராப் காலி செய்யவும்.'),
            t('Check fuel supply from tank (no blockage).', 'टैंक से फ्यूल सप्लाई देखो (ब्लॉक न हो).', 'ٹینک سے فیول سپلائی دیکھیں (بلاک نہ ہو).', 'டேங்கில் இருந்து ஃபியூல் சப்ளை பார்க்கவும் (அடைப்பு இல்லை).'),
            t('Still hunting → governor issue, call office.', 'फिर भी हंटिंग → गवर्नर, ऑफिस बताओ.', 'پھر بھی ہنٹنگ → گورنر، آفس بتائیں.', 'இன்னும் ஹண்ட்டிங் → கவர்னர், ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '🫙',
      s: t('Ran OUT of diesel (tank empty)',
            'डीजल खत्म हो गया (टैंक खाली)',
            'ڈیزل ختم ہو گیا (ٹینک خالی)',
            'டீசல் தீர்ந்துவிட்டது (டேங்க் காலி)'),
      c: [ t('Fuel tank empty / not refilled', 'टैंक खाली / भरा नहीं', 'ٹینک خالی / بھرا نہیں', 'டேங்க் காலி / நிரப்பப்படவில்லை'),
           t('Air entered the fuel system', 'सिस्टम में हवा घुसी', 'سسٹم میں ہوا گھسی', 'சிஸ்டத்தில் காற்று புகுந்தது') ],
      st: [ t('Fill diesel in the tank.', 'टैंक में डीजल भरो.', 'ٹینک میں ڈیزل بھریں.', 'டேங்கில் டீசல் நிரப்பவும்.'),
            t('Bleed / prime the fuel system to remove air.', 'फ्यूल सिस्टम ब्लीड/प्राइम करो (हवा निकालो).', 'فیول سسٹم بلیڈ/پرائم کریں (ہوا نکالیں).', 'ஃபியூல் சிஸ்டத்தை ப்ளீட்/ப்ரைம் செய்து காற்றை நீக்கவும்.'),
            t('Crank in short bursts, then start.', 'छोटे-छोटे क्रैंक करके स्टार्ट करो.', 'چھوٹے چھوٹے کرینک کر کے اسٹارٹ کریں.', 'குறுகிய க்ரேங்க் செய்து பிறகு ஸ்டார்ட் செய்யவும்.'),
            t('Keep tank above 1/4 to avoid air locks.', 'टैंक 1/4 से ऊपर रखो.', 'ٹینک 1/4 سے اوپر رکھیں.', 'டேங்கை 1/4 க்கு மேல் வைக்கவும்.') ] },

    { cat: 'mech', ic: '🔊', crit: true,
      s: t('KNOCKING / abnormal engine noise',
            'नॉकिंग / इंजन से असामान्य आवाज',
            'ناکنگ / انجن سے غیر معمولی آواز',
            'நாக்கிங் / இன்ஜினில் அசாதாரண சத்தம்'),
      c: [ t('Low oil / lubrication problem', 'ऑयल कम / लुब्रिकेशन', 'آئل کم / لبریکیشن', 'ஆயில் குறைவு / லூப்ரிகேஷன்'),
           t('Bad fuel / injector timing', 'खराब फ्यूल / इंजेक्टर टाइमिंग', 'خراب فیول / انجیکٹر ٹائمنگ', 'மோசமான ஃபியூல் / இன்ஜெக்டர் டைமிங்'),
           t('Worn bearing (internal)', 'बेयरिंग घिसा (अंदरूनी)', 'بیئرنگ گھسا (اندرونی)', 'பேரிங் தேய்வு (உள்ளே)') ],
      st: [ t('STOP the engine — do not keep running it.', 'इंजन बंद करो — मत चलाओ.', 'انجن بند کریں — مت چلائیں.', 'இன்ஜினை நிறுத்தவும் — ஓட்ட வேண்டாம்.'),
            t('Check oil level first.', 'पहले ऑयल लेवल देखो.', 'پہلے آئل لیول دیکھیں.', 'முதலில் ஆயில் அளவு பார்க்கவும்.'),
            t('Reduce load; note WHERE the noise is.', 'लोड कम करो; आवाज कहां से आ रही नोट करो.', 'لوڈ کم کریں؛ آواز کہاں سے آ رہی نوٹ کریں.', 'லோடை குறைக்கவும்; சத்தம் எங்கிருந்து வருகிறது என்று குறிக்கவும்.'),
            t('Internal / knocking noise → call office, do not run.', 'अंदरूनी आवाज → ऑफिस बताओ, मत चलाओ.', 'اندرونی آواز → آفس بتائیں، مت چلائیں.', 'உள் சத்தம் → ஆபீசுக்கு தெரிவிக்கவும், ஓட்ட வேண்டாம்.') ] },

    { cat: 'mech', ic: '⏱️', crit: true,
      s: t('OVERSPEED shutdown',
            'ओवरस्पीड शटडाउन',
            'اوور اسپیڈ شٹ ڈاؤن',
            'ஓவர்ஸ்பீடு ஷட்டவுன்'),
      c: [ t('Governor / actuator fault', 'गवर्नर/एक्चुएटर खराब', 'گورنر/ایکچویٹر خراب', 'கவர்னர்/ஆக்சுவேட்டர் பழுது'),
           t('Stuck fuel rack / linkage', 'फ्यूल रैक/लिंकेज अटका', 'فیول ریک/لنکیج اٹکا', 'ஃபியூல் ராக்/லிங்கேஜ் சிக்கல்'),
           t('Faulty speed sensor', 'स्पीड सेंसर खराब', 'اسپیڈ سینسر خراب', 'ஸ்பீடு சென்சார் பழுது') ],
      st: [ t('Do NOT keep restarting repeatedly.', 'बार-बार रीस्टार्ट मत करो.', 'بار بار ری اسٹارٹ مت کریں.', 'மீண்டும் மீண்டும் ரீஸ்டார்ட் செய்ய வேண்டாம்.'),
            t('Read the fault message on the controller.', 'कंट्रोलर पर फॉल्ट पढ़ो.', 'کنٹرولر پر فالٹ پڑھیں.', 'கன்ட்ரோலரில் ஃபால்ட் படிக்கவும்.'),
            t('Check the governor linkage moves freely.', 'गवर्नर लिंकेज फ्री है देखो.', 'گورنر لنکیج فری ہے دیکھیں.', 'கவர்னர் லிங்கேஜ் சுதந்திரமாக நகர்கிறதா பார்க்கவும்.'),
            t('Overspeed is serious → call office before running.', 'ओवरस्पीड गंभीर है → चलाने से पहले ऑफिस बताओ.', 'اوور اسپیڈ سنگین ہے → چلانے سے پہلے آفس بتائیں.', 'ஓவர்ஸ்பீடு தீவிரம் → ஓட்டும் முன் ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '🧪',
      s: t('Oil level RISING / diesel in the oil',
            'ऑयल लेवल बढ़ रहा / ऑयल में डीजल',
            'آئل لیول بڑھ رہا / آئل میں ڈیزل',
            'ஆயில் அளவு அதிகரிப்பு / ஆயிலில் டீசல்'),
      c: [ t('Running on very low load (wet stacking)', 'बहुत कम लोड पर चलना', 'بہت کم لوڈ پر چلنا', 'மிகக் குறைந்த லோடில் ஓடுதல்'),
           t('Leaking injector / fuel pump seal', 'इंजेक्टर/फ्यूल पंप सील लीक', 'انجیکٹر/فیول پمپ سیل لیک', 'இன்ஜெக்டர்/ஃபியூல் பம்ப் சீல் லீக்') ],
      st: [ t('Smell the dipstick — diesel smell = fuel in oil.', 'डिपस्टिक सूंघो — डीजल की गंध = ऑयल में फ्यूल.', 'ڈپ اسٹک سونگھیں — ڈیزل کی بو = آئل میں فیول.', 'டிப்ஸ்டிக்கை முகர்ந்து பார்க்கவும் — டீசல் வாசனை = ஆயிலில் ஃபியூல்.'),
            t('Apply proper load (at least 35%).', 'सही लोड दो (कम से कम 35%).', 'صحیح لوڈ دیں (کم از کم 35%).', 'சரியான லோடு கொடுக்கவும் (குறைந்தது 35%).'),
            t('Change engine oil & filter.', 'इंजन ऑयल व फिल्टर बदलो.', 'انجن آئل اور فلٹر بدلیں.', 'இன்ஜின் ஆயில் மற்றும் ஃபில்டரை மாற்றவும்.'),
            t('Keeps rising → injector / pump, call office.', 'फिर भी बढ़े → इंजेक्टर/पंप, ऑफिस बताओ.', 'پھر بھی بڑھے → انجیکٹر/پمپ، آفس بتائیں.', 'இன்னும் அதிகரித்தால் → இன்ஜெக்டர்/பம்ப், ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    // ================= ELECTRICAL =================
    { cat: 'elec', ic: '🔋',
      s: t('NO power output / NO voltage',
            'पावर नहीं / वोल्टेज नहीं',
            'پاور نہیں / وولٹیج نہیں',
            'பவர் இல்லை / வோல்ட்டேஜ் இல்லை'),
      c: [ t('Main breaker (MCCB) OFF or tripped', 'मेन ब्रेकर (MCCB) ऑफ/ट्रिप', 'مین بریکر (MCCB) آف/ٹرپ', 'மெயின் பிரேக்கர் (MCCB) ஆஃப்/ட்ரிப்'),
           t('AVR fault / no excitation', 'AVR खराब / एक्साइटेशन नहीं', 'AVR خراب / ایکسائٹیشن نہیں', 'AVR பழுது / எக்ஸைட்டேஷன் இல்லை'),
           t('Loose alternator connection', 'अल्टरनेटर कनेक्शन ढीला', 'الٹرنیٹر کنکشن ڈھیلا', 'ஆல்டர்நேட்டர் கனெக்‌ஷன் லூஸ்') ],
      st: [ t('Check the main breaker is ON (not tripped).', 'मेन ब्रेकर ऑन है देखो (ट्रिप तो नहीं).', 'مین بریکر آن ہے دیکھیں (ٹرپ تو نہیں).', 'மெயின் பிரேக்கர் ஆன் உள்ளதா பார்க்கவும் (ட்ரிப் இல்லையே).'),
            t('Check voltage on the panel meter.', 'पैनल मीटर पर वोल्टेज देखो.', 'پینل میٹر پر وولٹیج دیکھیں.', 'பேனல் மீட்டரில் வோல்ட்டேஜ் பார்க்கவும்.'),
            t('Check / tighten alternator output terminals (power OFF).', 'अल्टरनेटर टर्मिनल चेक/कसो (पावर बंद करके).', 'الٹرنیٹر ٹرمینل چیک/کسیں (پاور بند کر کے).', 'ஆல்டர்நேட்டர் டெர்மினல் பார்த்து இறுக்கவும் (பவர் ஆஃப்).'),
            t('No voltage + breaker ON → AVR fault, call office.', 'वोल्टेज नहीं + ब्रेकर ऑन → AVR फॉल्ट, ऑफिस बताओ.', 'وولٹیج نہیں + بریکر آن → AVR فالٹ، آفس بتائیں.', 'வோல்ட்டேஜ் இல்லை + பிரேக்கர் ஆன் → AVR ஃபால்ட், ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'elec', ic: '📉',
      s: t('LOW or FLUCTUATING voltage',
            'वोल्टेज कम या ऊपर-नीचे',
            'وولٹیج کم یا اوپر نیچے',
            'வோல்ட்டேஜ் குறைவு அல்லது ஏற்ற-இறக்கம்'),
      c: [ t('AVR fault / setting', 'AVR खराब/सेटिंग', 'AVR خراب/سیٹنگ', 'AVR பழுது/செட்டிங்'),
           t('Wrong engine speed (frequency)', 'इंजन स्पीड गलत (फ्रीक्वेंसी)', 'انجن اسپیڈ غلط (فریکوئنسی)', 'இன்ஜின் ஸ்பீடு தவறு (ஃப்ரீக்வென்சி)'),
           t('Loose connection / unbalanced load', 'कनेक्शन ढीला / लोड अनबैलेंस', 'کنکشن ڈھیلا / لوڈ ان بیلنس', 'கனெக்‌ஷன் லூஸ் / லோடு அன்பேலன்ஸ்') ],
      st: [ t('Check frequency — 50 Hz needs 1500 rpm.', 'फ्रीक्वेंसी देखो — 50Hz के लिए 1500 rpm.', 'فریکوئنسی دیکھیں — 50Hz کے لیے 1500 rpm.', 'ஃப்ரீக்வென்சி பார்க்கவும் — 50Hz க்கு 1500 rpm.'),
            t('Check & tighten all load connections.', 'सारे लोड कनेक्शन कसो.', 'سارے لوڈ کنکشن کسیں.', 'அனைத்து லோடு கனெக்‌ஷன்களையும் இறுக்கவும்.'),
            t('Balance the load across the 3 phases.', 'लोड को 3 फेज में बराबर बांटो.', 'لوڈ کو 3 فیز میں برابر بانٹیں.', 'லோடை 3 ஃபேஸில் சமமாக பிரிக்கவும்.'),
            t('Still unstable → AVR adjust / replace, call office.', 'फिर भी अनस्टेबल → AVR, ऑफिस बताओ.', 'پھر بھی ان اسٹیبل → AVR، آفس بتائیں.', 'இன்னும் சரியில்லை → AVR, ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'elec', ic: '⚠️',
      s: t('OVERLOAD / breaker keeps tripping',
            'ओवरलोड / ब्रेकर बार-बार ट्रिप',
            'اوورلوڈ / بریکر بار بار ٹرپ',
            'ஓவர்லோடு / பிரேக்கர் மீண்டும் ட்ரிப்'),
      c: [ t('Load more than generator capacity', 'लोड जेनरेटर क्षमता से ज्यादा', 'لوڈ جنریٹر گنجائش سے زیادہ', 'லோடு ஜெனரேட்டர் திறனை விட அதிகம்'),
           t('Short circuit in the load / cable', 'लोड/केबल में शॉर्ट सर्किट', 'لوڈ/کیبل میں شارٹ سرکٹ', 'லோடு/கேபிளில் ஷார்ட் சர்க்யூட்'),
           t('Unbalanced phases', 'फेज अनबैलेंस', 'فیز ان بیلنس', 'ஃபேஸ் அன்பேலன்ஸ்') ],
      st: [ t('Reduce / disconnect some load, then reset breaker.', 'कुछ लोड कम/हटाओ, फिर ब्रेकर रीसेट करो.', 'کچھ لوڈ کم/ہٹائیں، پھر بریکر ری سیٹ کریں.', 'சில லோடை குறைத்து/நீக்கி, பிரேக்கரை ரீசெட் செய்யவும்.'),
            t('Trips again with no load → check cable for short.', 'बिना लोड भी ट्रिप → केबल में शॉर्ट देखो.', 'بغیر لوڈ بھی ٹرپ → کیبل میں شارٹ دیکھیں.', 'லோடு இல்லாமலும் ட்ரிப் → கேபிளில் ஷார்ட் பார்க்கவும்.'),
            t('Measure current on each phase — balance them.', 'हर फेज का करंट नापो — बराबर करो.', 'ہر فیز کا کرنٹ ناپیں — برابر کریں.', 'ஒவ்வொரு ஃபேஸ் கரண்ட்டையும் அளந்து சமப்படுத்தவும்.') ] },

    { cat: 'elec', ic: '🔌',
      s: t('BATTERY not charging / charge warning',
            'बैटरी चार्ज नहीं / चार्ज वॉर्निंग',
            'بیٹری چارج نہیں / چارج وارننگ',
            'பேட்டரி சார்ஜ் ஆகவில்லை / சார்ஜ் எச்சரிக்கை'),
      c: [ t('Loose / broken charging-alternator belt', 'चार्जिंग अल्टरनेटर बेल्ट ढीली/टूटी', 'چارجنگ الٹرنیٹر بیلٹ ڈھیلی/ٹوٹی', 'சார்ஜிங் ஆல்டர்நேட்டர் பெல்ட் லூஸ்/அறுந்து'),
           t('Faulty charging alternator', 'चार्जिंग अल्टरनेटर खराब', 'چارجنگ الٹرنیٹر خراب', 'சார்ஜிங் ஆல்டர்நேட்டர் பழுது'),
           t('Bad battery / loose connection', 'बैटरी खराब / कनेक्शन ढीला', 'بیٹری خراب / کنکشن ڈھیلا', 'பேட்டரி பழுது / கனெக்‌ஷன் லூஸ்') ],
      st: [ t('Check the charging-alternator belt is tight.', 'चार्जिंग बेल्ट टाइट है देखो.', 'چارجنگ بیلٹ ٹائٹ ہے دیکھیں.', 'சார்ஜிங் பெல்ட் டைட்டாக உள்ளதா பார்க்கவும்.'),
            t('Engine running — battery should read 13.8–14.4 V.', 'इंजन चलते — बैटरी 13.8–14.4V दिखनी चाहिए.', 'انجن چلتے — بیٹری 13.8–14.4V دکھنی چاہیے.', 'இன்ஜின் ஓடும்போது — பேட்டரி 13.8–14.4V காட்ட வேண்டும்.'),
            t('Clean & tighten battery terminals.', 'टर्मिनल साफ करके कसो.', 'ٹرمینل صاف کر کے کسیں.', 'டெர்மினலை சுத்தம் செய்து இறுக்கவும்.'),
            t('No charge voltage → alternator fault, call office.', 'चार्ज वोल्टेज नहीं → अल्टरनेटर फॉल्ट.', 'چارج وولٹیج نہیں → الٹرنیٹر فالٹ.', 'சார்ஜ் வோல்ட்டேஜ் இல்லை → ஆல்டர்நேட்டர் பழுது.') ] },

    { cat: 'elec', ic: '🖥️',
      s: t('Controller shows FAULT / warning light',
            'कंट्रोलर पर फॉल्ट / वॉर्निंग लाइट',
            'کنٹرولر پر فالٹ / وارننگ لائٹ',
            'கன்ட்ரோலரில் ஃபால்ட் / எச்சரிக்கை விளக்கு'),
      c: [ t('A sensor or protection has tripped', 'कोई सेंसर/प्रोटेक्शन ट्रिप', 'کوئی سینسر/پروٹیکشن ٹرپ', 'ஏதோ சென்சார்/ப்ரொடெக்‌ஷன் ட்ரிப்'),
           t('Low oil / high temp / overspeed etc.', 'लो ऑयल / हाई टेम्प / ओवरस्पीड आदि', 'لو آئل / ہائی ٹمپ / اوور اسپیڈ وغیرہ', 'லோ ஆயில் / ஹை டெம்ப் / ஓவர்ஸ்பீடு') ],
      st: [ t('Read the exact fault text / code on the screen.', 'स्क्रीन पर फॉल्ट का टेक्स्ट/कोड पढ़ो.', 'اسکرین پر فالٹ کا ٹیکسٹ/کوڈ پڑھیں.', 'ஸ்கிரீனில் ஃபால்ட் டெக்ஸ்ட்/கோடை படிக்கவும்.'),
            t('Fix the cause (oil, coolant, fuel) first.', 'पहले कारण ठीक करो (ऑयल/कूलेंट/फ्यूल).', 'پہلے وجہ ٹھیک کریں (آئل/کولنٹ/فیول).', 'முதலில் காரணத்தை சரிசெய்யவும் (ஆயில்/கூலண்ட்/ஃபியூல்).'),
            t('Then RESET the controller & restart.', 'फिर कंट्रोलर रीसेट करके स्टार्ट करो.', 'پھر کنٹرولر ری سیٹ کر کے اسٹارٹ کریں.', 'பிறகு கன்ட்ரோலரை ரீசெட் செய்து ஸ்டார்ட் செய்யவும்.'),
            t('Unknown code → photo it & send to office.', 'कोड समझ न आए → फोटो भेजो ऑफिस.', 'کوڈ سمجھ نہ آئے → فوٹو بھیجیں آفس.', 'கோடு புரியவில்லை → போட்டோ எடுத்து ஆபீசுக்கு அனுப்பவும்.') ] },

    { cat: 'elec', ic: '⚡', crit: true,
      s: t('EARTH fault / electric shock risk — SAFETY',
            'अर्थ फॉल्ट / करंट लगने का खतरा — सेफ्टी',
            'ارتھ فالٹ / کرنٹ لگنے کا خطرہ — سیفٹی',
            'எர்த் ஃபால்ட் / ஷாக் அபாயம் — பாதுகாப்பு'),
      c: [ t('Insulation failure / damaged cable', 'इंसुलेशन खराब / केबल डैमेज', 'انسولیشن خراب / کیبل ڈیمیج', 'இன்சுலேஷன் பழுது / கேபிள் சேதம்'),
           t('Earthing missing or loose', 'अर्थिंग नहीं/ढीली', 'ارتھنگ نہیں/ڈھیلی', 'எர்த்திங் இல்லை/லூஸ்') ],
      st: [ t('STOP the generator & switch OFF the breaker first.', 'पहले जेनरेटर बंद करो व ब्रेकर ऑफ करो.', 'پہلے جنریٹر بند کریں اور بریکر آف کریں.', 'முதலில் ஜெனரேட்டரை நிறுத்தி பிரேக்கரை ஆஃப் செய்யவும்.'),
            t('Do NOT touch the body with wet hands.', 'गीले हाथ से बॉडी मत छुओ.', 'گیلے ہاتھ سے باڈی مت چھوئیں.', 'ஈரக் கையால் பாடியை தொட வேண்டாம்.'),
            t('Check earth connection is tight to the earth rod.', 'अर्थ कनेक्शन अर्थ रॉड से टाइट है देखो.', 'ارتھ کنکشن ارتھ راڈ سے ٹائٹ ہے دیکھیں.', 'எர்த் கனெக்‌ஷன் எர்த் ராடுடன் இறுக்கமாக உள்ளதா பார்க்கவும்.'),
            t('Call office before using — do not take risk.', 'इस्तेमाल से पहले ऑफिस बताओ — रिस्क मत लो.', 'استعمال سے پہلے آفس بتائیں — رسک مت لیں.', 'பயன்படுத்தும் முன் ஆபீசுக்கு தெரிவிக்கவும் — ரிஸ்க் எடுக்க வேண்டாம்.') ] },

    { cat: 'elec', ic: '🔗',
      s: t('Runs but WON’T take load / breaker won’t close',
            'चलता है पर लोड नहीं लेता / ब्रेकर बंद नहीं होता',
            'چلتا ہے پر لوڈ نہیں لیتا / بریکر بند نہیں ہوتا',
            'ஓடுகிறது ஆனா லோடு எடுக்கவில்லை / பிரேக்கர் க்ளோஸ் ஆகவில்லை'),
      c: [ t('No voltage (AVR / excitation)', 'वोल्टेज नहीं (AVR)', 'وولٹیج نہیں (AVR)', 'வோல்ட்டேஜ் இல்லை (AVR)'),
           t('Protection trip active', 'प्रोटेक्शन ट्रिप', 'پروٹیکشن ٹرپ', 'ப்ரொடெக்‌ஷன் ட்ரிப்'),
           t('Breaker / ATS fault', 'ब्रेकर/ATS खराब', 'بریکر/ATS خراب', 'பிரேக்கர்/ATS பழுது') ],
      st: [ t('Check voltage is present FIRST (panel meter).', 'पहले वोल्टेज देखो (पैनल मीटर).', 'پہلے وولٹیج دیکھیں (پینل میٹر).', 'முதலில் வோல்ட்டேஜ் உள்ளதா பார்க்கவும் (பேனல் மீட்டர்).'),
            t('Clear any protection trip, then reset.', 'प्रोटेक्शन ट्रिप क्लियर करके रीसेट करो.', 'پروٹیکشن ٹرپ کلیئر کر کے ری سیٹ کریں.', 'ப்ரொடெக்‌ஷன் ட்ரிப்பை க்ளியர் செய்து ரீசெட் செய்யவும்.'),
            t('Check breaker / changeover is healthy.', 'ब्रेकर/चेंजओवर ठीक है देखो.', 'بریکر/چینج اوور ٹھیک ہے دیکھیں.', 'பிரேக்கர்/சேஞ்ச்ஓவர் சரியா பார்க்கவும்.'),
            t('Voltage OK but no load → AVR / breaker, call office.', 'वोल्टेज ठीक पर लोड नहीं → AVR/ब्रेकर, ऑफिस.', 'وولٹیج ٹھیک پر لوڈ نہیں → AVR/بریکر، آفس.', 'வோல்ட்டேஜ் சரி ஆனா லோடு இல்லை → AVR/பிரேக்கர், ஆபீஸ்.') ] },

    { cat: 'elec', ic: '📊',
      s: t('ONE phase low / unbalanced output',
            'एक फेज कम / आउटपुट अनबैलेंस',
            'ایک فیز کم / آؤٹ پٹ ان بیلنس',
            'ஒரு ஃபேஸ் குறைவு / அவுட்புட் அன்பேலன்ஸ்'),
      c: [ t('Loose connection on one phase', 'एक फेज का कनेक्शन ढीला', 'ایک فیز کا کنکشن ڈھیلا', 'ஒரு ஃபேஸ் கனெக்‌ஷன் லூஸ்'),
           t('Unbalanced load on phases', 'फेज पर लोड अनबैलेंस', 'فیز پر لوڈ ان بیلنس', 'ஃபேஸில் லோடு அன்பேலன்ஸ்'),
           t('Blown diode in alternator', 'अल्टरनेटर का डायोड उड़ा', 'الٹرنیٹر کا ڈایوڈ اڑا', 'ஆல்டர்நேட்டர் டையோடு பழுது') ],
      st: [ t('Measure voltage on all 3 phases.', 'तीनों फेज का वोल्टेज नापो.', 'تینوں فیز کا وولٹیج ناپیں.', 'மூன்று ஃபேஸ் வோல்ட்டேஜையும் அளக்கவும்.'),
            t('Tighten all output connections (power OFF).', 'सभी आउटपुट कनेक्शन कसो (पावर बंद).', 'سبھی آؤٹ پٹ کنکشن کسیں (پاور بند).', 'அனைத்து அவுட்புட் கனெக்‌ஷனையும் இறுக்கவும் (பவர் ஆஃப்).'),
            t('Move load to balance the 3 phases.', 'लोड को 3 फेज में बराबर करो.', 'لوڈ کو 3 فیز میں برابر کریں.', 'லோடை 3 ஃபேஸில் சமப்படுத்தவும்.'),
            t('One phase still low → alternator diode, call office.', 'फिर भी एक फेज कम → डायोड, ऑफिस.', 'پھر بھی ایک فیز کم → ڈایوڈ، آفس.', 'இன்னும் ஒரு ஃபேஸ் குறைவு → டையோடு, ஆபீஸ்.') ] },

    { cat: 'elec', ic: '🧯',
      s: t('Control panel DEAD / fuse blown',
            'कंट्रोल पैनल डेड / फ्यूज उड़ा',
            'کنٹرول پینل ڈیڈ / فیوز اڑا',
            'கன்ட்ரோல் பேனல் டெட் / ஃபியூஸ் பழுது'),
      c: [ t('Flat / disconnected battery', 'बैटरी डाउन/कटी', 'بیٹری ڈاؤن/کٹی', 'பேட்டரி டவுன்/கழன்று'),
           t('Blown control fuse', 'कंट्रोल फ्यूज उड़ा', 'کنٹرول فیوز اڑا', 'கன்ட்ரோல் ஃபியூஸ் பழுது'),
           t('Loose panel supply wire', 'पैनल सप्लाई वायर ढीला', 'پینل سپلائی وائر ڈھیلا', 'பேனல் சப்ளை வயர் லூஸ்') ],
      st: [ t('Check battery voltage & terminals.', 'बैटरी वोल्टेज व टर्मिनल देखो.', 'بیٹری وولٹیج اور ٹرمینل دیکھیں.', 'பேட்டரி வோல்ட்டேஜ் மற்றும் டெர்மினல் பார்க்கவும்.'),
            t('Check the control fuse — replace same rating.', 'कंट्रोल फ्यूज देखो — सेम रेटिंग बदलो.', 'کنٹرول فیوز دیکھیں — سیم ریٹنگ بدلیں.', 'கன்ட்ரோல் ஃபியூஸ் பார்க்கவும் — அதே ரேட்டிங் மாற்றவும்.'),
            t('Check panel supply connections are tight.', 'पैनल सप्लाई कनेक्शन कसे हैं देखो.', 'پینل سپلائی کنکشن کسے ہیں دیکھیں.', 'பேனல் சப்ளை கனெக்‌ஷன் இறுக்கமா உள்ளதா பார்க்கவும்.'),
            t('Fuse blows again → short circuit, call office.', 'फ्यूज फिर उड़े → शॉर्ट सर्किट, ऑफिस.', 'فیوز پھر اڑے → شارٹ سرکٹ، آفس.', 'ஃபியூஸ் மீண்டும் பழுது → ஷார்ட் சர்க்யூட், ஆபீஸ்.') ] }
  ];

  var UI = {
    title: t('Troubleshooting Guide', 'ट्रबलशूटिंग गाइड', 'ٹربل شوٹنگ گائیڈ', 'ட்ரபிள்ஷூட்டிங் கைடு'),
    sub: t('Find the problem → follow the steps', 'समस्या ढूंढो → स्टेप्स फॉलो करो', 'مسئلہ ڈھونڈیں → اسٹیپس فالو کریں', 'சிக்கலை கண்டறியவும் → ஸ்டெப்களை பின்பற்றவும்'),
    back: t('Back to jobs', 'कामों पर वापस', 'کاموں پر واپس', 'வேலைகளுக்கு திரும்பு'),
    search: t('Search a problem…', 'समस्या खोजो…', 'مسئلہ تلاش کریں…', 'சிக்கலை தேடவும்…'),
    mech: t('Mechanical / Engine', 'मैकेनिकल / इंजन', 'میکینیکل / انجن', 'மெக்கானிக்கல் / இன்ஜின்'),
    elec: t('Electrical', 'इलेक्ट्रिकल', 'الیکٹریکل', 'எலக்ட்ரிக்கல்'),
    causes: t('Likely cause', 'संभावित कारण', 'ممکنہ وجہ', 'சாத்தியமான காரணம்'),
    steps: t('What to do — step by step', 'क्या करें — स्टेप बाय स्टेप', 'کیا کریں — اسٹیپ بائی اسٹیپ', 'என்ன செய்வது — படிப்படியாக'),
    crit: t('STOP first', 'पहले बंद करो', 'پہلے بند کریں', 'முதலில் நிறுத்து'),
    none: t('No matching problem. Try another word.', 'कोई मैच नहीं. दूसरा शब्द डालो.', 'کوئی میچ نہیں. دوسرا لفظ ڈالیں.', 'பொருத்தம் இல்லை. வேறு வார்த்தை முயற்சிக்கவும்.'),
    safety: t('Safety first: for any electrical fault, STOP the generator & switch off the breaker before touching. Wear your PPE.',
              'सेफ्टी पहले: किसी भी इलेक्ट्रिकल फॉल्ट में, छूने से पहले जेनरेटर बंद करो व ब्रेकर ऑफ करो. PPE पहनो.',
              'سیفٹی پہلے: کسی بھی الیکٹریکل فالٹ میں، چھونے سے پہلے جنریٹر بند کریں اور بریکر آف کریں. PPE پہنیں.',
              'பாதுகாப்பு முதலில்: எந்த எலக்ட்ரிக்கல் ஃபால்ட்டிற்கும், தொடுவதற்கு முன் ஜெனரேட்டரை நிறுத்தி பிரேக்கரை ஆஃப் செய்யவும். PPE அணியவும்.'),
    callout: t('Can’t fix it? Tap "Report breakdown" on the job, or call the office.',
               'ठीक न हो? जॉब पर "Report breakdown" दबाओ या ऑफिस को कॉल करो.',
               'ٹھیک نہ ہو؟ جاب پر "Report breakdown" دبائیں یا آفس کو کال کریں.',
               'சரிசெய்ய முடியவில்லையா? ஜாபில் "Report breakdown" அழுத்தவும் அல்லது ஆபீசுக்கு கால் செய்யவும்.')
  };

  var LANGS = [ ['en', 'EN'], ['hi', 'हिंदी'], ['ur', 'اردو'], ['ta', 'தமிழ்'] ];
  function getLang() { try { return localStorage.getItem('techTroubleLang') || 'en'; } catch (e) { return 'en'; } }
  function setLang(l) { try { localStorage.setItem('techTroubleLang', l); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function ensureStyle() {
    if (document.getElementById('dtsStyle')) return;
    var st = document.createElement('style'); st.id = 'dtsStyle';
    st.textContent =
      '.dts{--mech:#35c6c0;--elec:#f4a83a}' +
      '.dts-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}' +
      '.dts-back{background:#1a2634;border:1px solid rgba(255,255,255,.12);color:#cfe0f0;border-radius:11px;padding:9px 14px;font-size:14px;font-weight:800;cursor:pointer}' +
      '.dts-back:active{transform:scale(.97)}' +
      '.dts-lang{margin-left:auto;display:flex;gap:3px;background:#0f1824;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:4px}' +
      '.dts-lang button{background:none;border:none;color:#8b98a8;font-size:12.5px;font-weight:800;padding:7px 10px;border-radius:9px;cursor:pointer;white-space:nowrap}' +
      '.dts-lang button.on{background:#f4a83a;color:#1a1300}' +
      '.dts-h1{font-size:22px;font-weight:900;color:#fff;margin:4px 0 1px;display:flex;align-items:center;gap:9px}' +
      '.dts-h1 .em{font-size:23px}' +
      '.dts-sub{color:#8b98a8;font-size:13px;margin-bottom:13px}' +
      '.dts-search{width:100%;background:#0f1824;border:1px solid rgba(255,255,255,.12);color:#eef3f7;border-radius:13px;padding:12px 14px;font-size:15px;outline:none;margin-bottom:14px}' +
      '.dts-search:focus{border-color:#f4a83a}' +
      '.dts-safety{background:rgba(240,101,90,.12);border:1px solid rgba(240,101,90,.4);color:#ffb0a6;border-radius:13px;padding:11px 13px;font-size:13px;line-height:1.5;margin-bottom:16px;display:flex;gap:9px}' +
      '.dts-safety .ic{font-size:17px;flex:0 0 auto}' +
      '.dts-cat{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:900;letter-spacing:.06em;text-transform:uppercase;color:#fff;margin:18px 0 10px}' +
      '.dts-cat .dot{width:9px;height:9px;border-radius:50%}' +
      '.dts-cat.mech .dot{background:var(--mech)} .dts-cat.elec .dot{background:var(--elec)}' +
      '.dts-cat .n{margin-left:auto;color:#5f6b78;font-weight:800;font-size:11px;letter-spacing:0}' +
      '.dts-item{position:relative;background:#121a26;border:1px solid rgba(255,255,255,.08);border-radius:15px;margin-bottom:10px;overflow:hidden}' +
      '.dts-item::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:4px;background:var(--mech)}' +
      '.dts-item.elec::before{background:var(--elec)}' +
      '.dts-head{display:flex;align-items:center;gap:11px;padding:14px 15px;cursor:pointer}' +
      '.dts-ic{width:40px;height:40px;flex:0 0 auto;border-radius:12px;background:#0c141f;display:grid;place-items:center;font-size:20px}' +
      '.dts-s{font-size:14.5px;font-weight:800;color:#eef3f7;line-height:1.35;flex:1}' +
      '.dts-tag{font-size:9.5px;font-weight:900;letter-spacing:.03em;background:rgba(240,101,90,.18);color:#ff8f82;border:1px solid rgba(240,101,90,.5);border-radius:7px;padding:2px 6px;margin-top:4px;display:inline-block}' +
      '.dts-chev{color:#5f6b78;font-size:15px;transition:transform .2s;flex:0 0 auto}' +
      '.dts-item.open .dts-chev{transform:rotate(90deg)}' +
      '.dts [dir="rtl"] .dts-chev,.dts-item.rtl .dts-chev{transform:scaleX(-1)}' +
      '.dts-item.rtl.open .dts-chev{transform:rotate(90deg)}' +
      '.dts-body{display:none;padding:3px 15px 15px;border-top:1px solid rgba(255,255,255,.07)}' +
      '.dts-item.open .dts-body{display:block;animation:dtsIn .18s ease}' +
      '@keyframes dtsIn{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}' +
      '.dts-lab{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#f4a83a;font-weight:900;margin:13px 0 7px}' +
      '.dts-c{display:flex;gap:8px;align-items:flex-start;color:#c3cedb;font-size:13.5px;line-height:1.5;margin-bottom:6px}' +
      '.dts-c .d{color:#f0655a;font-weight:900;flex:0 0 auto}' +
      '.dts-step{display:flex;gap:11px;align-items:flex-start;font-size:14.5px;line-height:1.5;color:#eef3f7;margin-bottom:9px}' +
      '.dts-step .n{width:24px;height:24px;flex:0 0 auto;border-radius:50%;background:#1668d6;color:#fff;display:grid;place-items:center;font-size:12px;font-weight:800;margin-top:1px}' +
      '.dts-note{background:#0c141f;border:1px dashed rgba(255,255,255,.18);border-radius:13px;padding:12px 14px;color:#9fb0c0;font-size:13px;margin-top:16px;line-height:1.5}' +
      '.dts-empty{color:#5f6b78;text-align:center;padding:30px 10px;font-size:14px}' +
      '.dts [dir="rtl"]{text-align:right}';
    document.head.appendChild(st);
  }

  function render(el, onBack) {
    ensureStyle();
    var L = getLang();
    var rtl = (L === 'ur');
    var query = (window.__dtsQuery || '');
    function tr(o) { return esc(o[L] || o.en); }
    function matches(it) {
      if (!query) return true;
      var q = query.toLowerCase();
      var blob = [it.s, UI.causes].concat(it.c).concat(it.st).map(function (o) { return (o[L] || o.en || '') + ' ' + (o.en || ''); }).join(' ').toLowerCase();
      return blob.indexOf(q) !== -1;
    }
    var dir = rtl ? ' dir="rtl"' : '';
    var h = '<div class="dts"' + dir + '>';
    h += '<div class="dts-top">';
    h += '<button class="dts-back" id="dtsBack">' + (rtl ? '' : '‹ ') + tr(UI.back) + (rtl ? ' ›' : '') + '</button>';
    h += '<div class="dts-lang">' + LANGS.map(function (p) { return '<button data-l="' + p[0] + '" class="' + (p[0] === L ? 'on' : '') + '">' + p[1] + '</button>'; }).join('') + '</div>';
    h += '</div>';
    h += '<div class="dts-h1"><span class="em">🛠️</span>' + tr(UI.title) + '</div>';
    h += '<div class="dts-sub">' + tr(UI.sub) + '</div>';
    h += '<input class="dts-search" id="dtsSearch" placeholder="' + tr(UI.search) + '" value="' + esc(query) + '"' + dir + '>';
    h += '<div class="dts-safety"><span class="ic">⚠️</span><span>' + tr(UI.safety) + '</span></div>';

    var any = 0;
    ['mech', 'elec'].forEach(function (cat) {
      var items = DATA.filter(function (it) { return it.cat === cat && matches(it); });
      if (!items.length) return;
      any += items.length;
      h += '<div class="dts-cat ' + cat + '"><span class="dot"></span>' + tr(cat === 'mech' ? UI.mech : UI.elec) + '<span class="n">' + items.length + '</span></div>';
      items.forEach(function (it) {
        var gi = DATA.indexOf(it);
        h += '<div class="dts-item ' + cat + (rtl ? ' rtl' : '') + '" data-i="' + gi + '">';
        h += '<div class="dts-head"><div class="dts-ic">' + it.ic + '</div><div class="dts-s">' + tr(it.s) + (it.crit ? '<br><span class="dts-tag">⚠ ' + tr(UI.crit) + '</span>' : '') + '</div><div class="dts-chev">▶</div></div>';
        h += '<div class="dts-body">';
        h += '<div class="dts-lab">' + tr(UI.causes) + '</div>';
        it.c.forEach(function (c) { h += '<div class="dts-c"><span class="d">•</span><span>' + tr(c) + '</span></div>'; });
        h += '<div class="dts-lab">' + tr(UI.steps) + '</div>';
        it.st.forEach(function (s, n) { h += '<div class="dts-step"><span class="n">' + (n + 1) + '</span><span>' + tr(s) + '</span></div>'; });
        h += '</div></div>';
      });
    });
    if (!any) h += '<div class="dts-empty">' + tr(UI.none) + '</div>';
    h += '<div class="dts-note">' + tr(UI.callout) + '</div>';
    h += '</div>';
    el.innerHTML = h;

    el.querySelector('#dtsBack').addEventListener('click', function () { window.__dtsQuery = ''; if (typeof onBack === 'function') onBack(); });
    el.querySelectorAll('.dts-lang button').forEach(function (b) {
      b.addEventListener('click', function () { setLang(b.getAttribute('data-l')); render(el, onBack); });
    });
    var sb = el.querySelector('#dtsSearch');
    sb.addEventListener('input', function () {
      window.__dtsQuery = sb.value; var pos = sb.selectionStart;
      render(el, onBack);
      var ns = el.querySelector('#dtsSearch'); if (ns) { ns.focus(); try { ns.setSelectionRange(pos, pos); } catch (e) {} }
    });
    el.querySelectorAll('.dts-item .dts-head').forEach(function (hd) {
      hd.addEventListener('click', function () { hd.parentNode.classList.toggle('open'); });
    });
  }

  window.DeluxeTroubleshoot = { open: render, data: DATA };
})();
