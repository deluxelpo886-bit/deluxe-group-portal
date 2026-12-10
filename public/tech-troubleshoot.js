/* Deluxe Technician — Breakdown Troubleshooting Guide
 * Point-to-point engine/generator fault guide, split Mechanical / Electrical.
 * Three languages: English · हिंदी · தமிழ்.
 * Exposes window.DeluxeTroubleshoot.open(screenEl, onBack).
 */
(function () {
  if (window.DeluxeTroubleshoot) return;

  // t(en, hi, ta) -> small trilingual object
  function t(en, hi, ta) { return { en: en, hi: hi, ta: ta }; }

  var DATA = [
    // ---------------- MECHANICAL ----------------
    { cat: 'mech', ic: '🔌',
      s: t('Engine will NOT crank (starter does not turn)',
            'इंजन क्रैंक नहीं होता (स्टार्टर नहीं घूमता)',
            'இன்ஜின் க்ரேங்க் ஆகவில்லை (ஸ்டார்ட்டர் சுழலவில்லை)'),
      c: [ t('Dead or low battery', 'बैटरी डाउन या कमजोर', 'பேட்டரி டவுன் / சார்ஜ் குறைவு'),
           t('Loose / corroded battery terminals', 'बैटरी टर्मिनल ढीले या जंग लगे', 'பேட்டரி டெர்மினல் லூஸ் / துரு'),
           t('Emergency STOP button pressed', 'इमरजेंसी स्टॉप दबा हुआ है', 'எமர்ஜென்சி ஸ்டாப் அழுத்தப்பட்டுள்ளது'),
           t('Faulty starter motor', 'स्टार्टर मोटर खराब', 'ஸ்டார்ட்டர் மோட்டார் பழுது') ],
      st: [ t('Release the emergency stop (turn/pull out).', 'इमरजेंसी स्टॉप छोड़ो (घुमा/खींच कर).', 'எமர்ஜென்சி ஸ்டாப்பை விடுவிக்கவும் (சுழற்றி/இழுத்து).'),
            t('Check battery voltage — must be above 12 V.', 'बैटरी वोल्टेज देखो — 12V से ऊपर होना चाहिए.', 'பேட்டரி வோல்ட்டேஜ் பார்க்கவும் — 12V க்கு மேல் இருக்க வேண்டும்.'),
            t('Clean & tighten both battery terminals.', 'दोनों टर्मिनल साफ करके कसो.', 'இரண்டு டெர்மினலையும் சுத்தம் செய்து இறுக்கவும்.'),
            t('If battery OK but no crank — check starter & solenoid.', 'बैटरी ठीक पर क्रैंक नहीं — स्टार्टर/सोलेनॉइड देखो.', 'பேட்டரி சரி ஆனா க்ரேங்க் இல்லை — ஸ்டார்ட்டர்/சொலினாய்டு பார்க்கவும்.') ] },

    { cat: 'mech', ic: '⛽',
      s: t('Engine CRANKS but will not start',
            'इंजन क्रैंक होता है पर स्टार्ट नहीं होता',
            'இன்ஜின் க்ரேங்க் ஆகுது ஆனா ஸ்டார்ட் ஆகவில்லை'),
      c: [ t('No fuel / air lock in fuel line', 'डीजल नहीं / फ्यूल लाइन में हवा', 'டீசல் இல்லை / ஃபியூல் லைனில் காற்று'),
           t('Clogged fuel filter', 'फ्यूल फिल्टर जाम', 'ஃபியூல் ஃபில்டர் அடைப்பு'),
           t('Fuel solenoid not working', 'फ्यूल सोलेनॉइड काम नहीं कर रहा', 'ஃபியூல் சொலினாய்டு வேலை செய்யவில்லை'),
           t('Water in fuel', 'डीजल में पानी', 'டீசலில் தண்ணீர்') ],
      st: [ t('Check fuel level in tank.', 'टैंक में डीजल देखो.', 'டேங்கில் டீசல் அளவு பார்க்கவும்.'),
            t('Bleed air from the fuel system.', 'फ्यूल सिस्टम से हवा निकालो (ब्लीड).', 'ஃபியூல் சிஸ்டத்தில் இருந்து காற்றை நீக்கவும் (ப்ளீட்).'),
            t('Drain water trap; replace fuel filter if dirty.', 'वाटर ट्रैप खाली करो; फिल्टर गंदा हो तो बदलो.', 'வாட்டர் ட்ராப்பை காலி செய்யவும்; ஃபில்டர் அழுக்காக இருந்தால் மாற்றவும்.'),
            t('Listen for solenoid "click" on start — else check wiring.', 'स्टार्ट पर सोलेनॉइड की "क्लिक" सुनो — नहीं तो वायरिंग देखो.', 'ஸ்டார்ட்டில் சொலினாய்டு "க்ளிக்" ஒலி கேட்கவும் — இல்லையெனில் வயரிங் பார்க்கவும்.') ] },

    { cat: 'mech', ic: '🔁',
      s: t('Engine STARTS then STOPS',
            'इंजन स्टार्ट होकर बंद हो जाता है',
            'இன்ஜின் ஸ்டார்ட் ஆகி நின்றுவிடுகிறது'),
      c: [ t('Low oil pressure shutdown', 'लो ऑयल प्रेशर शटडाउन', 'லோ ஆயில் பிரஷர் ஷட்டவுன்'),
           t('High temperature shutdown', 'हाई टेम्परेचर शटडाउन', 'ஹை டெம்பரேச்சர் ஷட்டவுன்'),
           t('Fuel starvation / air in fuel', 'फ्यूल की कमी / हवा', 'ஃபியூல் குறைவு / காற்று'),
           t('Faulty sensor', 'सेंसर खराब', 'சென்சார் பழுது') ],
      st: [ t('Read the fault message on the controller FIRST.', 'पहले कंट्रोलर पर फॉल्ट मैसेज पढ़ो.', 'முதலில் கன்ட்ரோலரில் ஃபால்ட் மெசேஜ் படிக்கவும்.'),
            t('Check engine OIL level and COOLANT level.', 'इंजन ऑयल और कूलेंट लेवल देखो.', 'இன்ஜின் ஆயில் மற்றும் கூலண்ட் அளவு பார்க்கவும்.'),
            t('Bleed fuel; drain water trap.', 'फ्यूल ब्लीड करो; वाटर ट्रैप खाली करो.', 'ஃபியூலை ப்ளீட் செய்யவும்; வாட்டர் ட்ராப் காலி செய்யவும்.'),
            t('If no cause found, note the fault code & call office.', 'कारण न मिले तो फॉल्ट कोड नोट करके ऑफिस को बताओ.', 'காரணம் தெரியவில்லை என்றால் ஃபால்ட் கோடை குறித்து ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '🛢️',
      s: t('LOW OIL PRESSURE warning / shutdown',
            'लो ऑयल प्रेशर वॉर्निंग / शटडाउन',
            'லோ ஆயில் பிரஷர் எச்சரிக்கை / ஷட்டவுன்'),
      c: [ t('Low engine oil level', 'इंजन ऑयल कम', 'இன்ஜின் ஆயில் குறைவு'),
           t('Oil leak', 'ऑयल लीक', 'ஆயில் லீக்'),
           t('Blocked oil filter', 'ऑयल फिल्टर जाम', 'ஆயில் ஃபில்டர் அடைப்பு'),
           t('Faulty oil pressure sensor', 'ऑयल प्रेशर सेंसर खराब', 'ஆயில் பிரஷர் சென்சார் பழுது') ],
      st: [ t('STOP the engine immediately — do not run it.', 'इंजन तुरंत बंद करो — मत चलाओ.', 'இன்ஜினை உடனே நிறுத்தவும் — ஓட்ட வேண்டாம்.'),
            t('Check oil level with dipstick; top up correct grade.', 'डिपस्टिक से ऑयल देखो; सही ग्रेड ऑयल डालो.', 'டிப்ஸ்டிக் மூலம் ஆயில் பார்த்து, சரியான கிரேடு ஆயில் நிரப்பவும்.'),
            t('Check under engine for oil leaks.', 'इंजन के नीचे लीक देखो.', 'இன்ஜினுக்கு கீழே லீக் பார்க்கவும்.'),
            t('Replace oil filter if due; recheck pressure.', 'फिल्टर ड्यू हो तो बदलो; दुबारा प्रेशर देखो.', 'ஃபில்டர் டியூ என்றால் மாற்றி, மீண்டும் பிரஷர் பார்க்கவும்.') ] },

    { cat: 'mech', ic: '🌡️',
      s: t('HIGH TEMPERATURE / overheating',
            'हाई टेम्परेचर / ओवरहीटिंग',
            'ஹை டெம்பரேச்சர் / அதிக வெப்பம்'),
      c: [ t('Low coolant / water', 'कूलेंट/पानी कम', 'கூலண்ட்/தண்ணீர் குறைவு'),
           t('Blocked / dirty radiator', 'रेडिएटर जाम/गंदा', 'ரேடியேட்டர் அடைப்பு/அழுக்கு'),
           t('Broken or loose fan belt', 'फैन बेल्ट टूटी/ढीली', 'ஃபேன் பெல்ட் அறுந்து/லூஸ்'),
           t('Air flow blocked around genset', 'जेनसेट के चारों ओर हवा रुकी', 'ஜென்செட் சுற்றி காற்றோட்டம் தடை') ],
      st: [ t('Let it cool — do NOT open radiator cap when hot.', 'ठंडा होने दो — गरम में रेडिएटर कैप मत खोलो.', 'ஆறவிடவும் — சூடாக இருக்கும்போது ரேடியேட்டர் கேப் திறக்க வேண்டாம்.'),
            t('Check & top up coolant level.', 'कूलेंट लेवल देखो व भरो.', 'கூலண்ட் அளவு பார்த்து நிரப்பவும்.'),
            t('Clean radiator fins; check fan belt tension.', 'रेडिएटर साफ करो; बेल्ट टेंशन देखो.', 'ரேடியேட்டரை சுத்தம் செய்யவும்; பெல்ட் டென்ஷன் பார்க்கவும்.'),
            t('Make sure louvers/doors are open for air flow.', 'हवा के लिए लूवर/दरवाजे खुले रखो.', 'காற்றோட்டத்திற்கு லூவர்/கதவுகள் திறந்திருக்க வேண்டும்.') ] },

    { cat: 'mech', ic: '💨',
      s: t('BLACK smoke from exhaust',
            'एग्जॉस्ट से काला धुआं',
            'எக்ஸாஸ்ட்டில் இருந்து கருப்பு புகை'),
      c: [ t('Overload (too much load)', 'ओवरलोड (ज्यादा लोड)', 'ஓவர்லோடு (அதிக லோடு)'),
           t('Clogged air filter', 'एयर फिल्टर जाम', 'ஏர் ஃபில்டர் அடைப்பு'),
           t('Bad injectors / over-fuelling', 'इंजेक्टर खराब / ज्यादा फ्यूल', 'இன்ஜெக்டர் பழுது / அதிக ஃபியூல்') ],
      st: [ t('Reduce the load; check against kVA rating.', 'लोड कम करो; kVA रेटिंग से मिलाओ.', 'லோடை குறைக்கவும்; kVA ரேட்டிங்குடன் சரிபார்க்கவும்.'),
            t('Replace / clean the air filter.', 'एयर फिल्टर बदलो/साफ करो.', 'ஏர் ஃபில்டரை மாற்றவும்/சுத்தம் செய்யவும்.'),
            t('If still smoking — check injectors (workshop).', 'फिर भी धुआं — इंजेक्टर चेक (वर्कशॉप).', 'இன்னும் புகை என்றால் — இன்ஜெக்டர் பார்க்கவும் (வொர்க்ஷாப்).') ] },

    { cat: 'mech', ic: '☁️',
      s: t('WHITE / BLUE smoke',
            'सफेद / नीला धुआं',
            'வெள்ளை / நீல புகை'),
      c: [ t('Running on too LOW load (wet stacking)', 'बहुत कम लोड पर चलना (वेट स्टैकिंग)', 'மிகக் குறைந்த லோடில் ஓடுதல் (வெட் ஸ்டாக்கிங்)'),
           t('Water in fuel / coolant leak into cylinder', 'फ्यूल में पानी / कूलेंट लीक', 'ஃபியூலில் தண்ணீர் / கூலண்ட் லீக்'),
           t('Worn rings — burning engine oil', 'रिंग घिसी — ऑयल जल रहा', 'ரிங் தேய்வு — ஆயில் எரிகிறது') ],
      st: [ t('Apply proper load — at least 35% of rating.', 'सही लोड दो — रेटिंग का कम से कम 35%.', 'சரியான லோடு கொடுக்கவும் — ரேட்டிங்கில் குறைந்தது 35%.'),
            t('White smoke + load OK → check for water in fuel.', 'सफेद धुआं + लोड ठीक → फ्यूल में पानी देखो.', 'வெள்ளை புகை + லோடு சரி → ஃபியூலில் தண்ணீர் பார்க்கவும்.'),
            t('Blue smoke → oil burning; note oil usage, call office.', 'नीला धुआं → ऑयल जल रहा; ऑफिस को बताओ.', 'நீல புகை → ஆயில் எரிகிறது; ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'mech', ic: '💧',
      s: t('FUEL / OIL / WATER leak',
            'फ्यूल / ऑयल / पानी लीक',
            'ஃபியூல் / ஆயில் / தண்ணீர் லீக்'),
      c: [ t('Loose fitting or clamp', 'फिटिंग/क्लैंप ढीली', 'ஃபிட்டிங்/கிளாம்ப் லூஸ்'),
           t('Cracked pipe / hose', 'पाइप/होज फटा', 'பைப்/ஹோஸ் வெடிப்பு'),
           t('Filter seal or gasket', 'फिल्टर सील/गैसकेट', 'ஃபில்டர் சீல்/காஸ்கெட்') ],
      st: [ t('Find the exact leak point & wipe clean to confirm.', 'लीक का ठीक पॉइंट ढूंढो, पोंछ कर पक्का करो.', 'லீக் இடத்தை சரியாக கண்டறிந்து, துடைத்து உறுதி செய்யவும்.'),
            t('Tighten the fitting / replace the seal or hose.', 'फिटिंग कसो / सील या होज बदलो.', 'ஃபிட்டிங் இறுக்கவும் / சீல் அல்லது ஹோஸ் மாற்றவும்.'),
            t('Clean spill; put a drip tray; never leave diesel on floor.', 'स्पिल साफ करो; ड्रिप ट्रे लगाओ.', 'சிந்தியதை சுத்தம் செய்யவும்; ட்ரிப் ட்ரே வைக்கவும்.') ] },

    { cat: 'mech', ic: '📳',
      s: t('Excessive VIBRATION or noise',
            'ज्यादा वाइब्रेशन या आवाज',
            'அதிக அதிர்வு அல்லது சத்தம்'),
      c: [ t('Loose anti-vibration mounts / bolts', 'एंटी-वाइब्रेशन माउंट/बोल्ट ढीले', 'ஆன்டி-வைப்ரேஷன் மவுண்ட்/போல்ட் லூஸ்'),
           t('Worn bearing / alignment', 'बेयरिंग घिसा / अलाइनमेंट', 'பேரிங் தேய்வு / அலைன்மெண்ட்'),
           t('Uneven foundation / base', 'असमान जमीन/बेस', 'சமமற்ற தரை/பேஸ்') ],
      st: [ t('Check & tighten all mounting bolts.', 'सभी माउंटिंग बोल्ट चेक करके कसो.', 'அனைத்து மவுண்டிங் போல்ட்களையும் பார்த்து இறுக்கவும்.'),
            t('Check anti-vibration pads.', 'एंटी-वाइब्रेशन पैड देखो.', 'ஆன்டி-வைப்ரேஷன் பேட் பார்க்கவும்.'),
            t('If bearing noise — stop & call office/workshop.', 'बेयरिंग की आवाज — बंद करके ऑफिस बताओ.', 'பேரிங் சத்தம் என்றால் — நிறுத்தி ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    // ---------------- ELECTRICAL ----------------
    { cat: 'elec', ic: '🔋',
      s: t('NO power output / NO voltage',
            'पावर नहीं / वोल्टेज नहीं',
            'பவர் இல்லை / வோல்ட்டேஜ் இல்லை'),
      c: [ t('Main breaker (MCCB) OFF or tripped', 'मेन ब्रेकर (MCCB) ऑफ/ट्रिप', 'மெயின் பிரேக்கர் (MCCB) ஆஃப்/ட்ரிப்'),
           t('AVR fault / no excitation', 'AVR खराब / एक्साइटेशन नहीं', 'AVR பழுது / எக்ஸைட்டேஷன் இல்லை'),
           t('Loose alternator connection', 'अल्टरनेटर कनेक्शन ढीला', 'ஆல்டர்நேட்டர் கனெக்‌ஷன் லூஸ்') ],
      st: [ t('Check the main breaker is ON (not tripped).', 'मेन ब्रेकर ऑन है देखो (ट्रिप तो नहीं).', 'மெயின் பிரேக்கர் ஆன் உள்ளதா பார்க்கவும் (ட்ரிப் இல்லையே).'),
            t('Check voltage on the panel meter.', 'पैनल मीटर पर वोल्टेज देखो.', 'பேனல் மீட்டரில் வோல்ட்டேஜ் பார்க்கவும்.'),
            t('Check/tighten alternator output terminals (power OFF).', 'अल्टरनेटर टर्मिनल चेक/कसो (पावर बंद करके).', 'ஆல்டர்நேட்டர் டெர்மினல் பார்த்து இறுக்கவும் (பவர் ஆஃப்).'),
            t('No voltage + breaker ON → AVR fault, call office.', 'वोल्टेज नहीं + ब्रेकर ऑन → AVR फॉल्ट, ऑफिस बताओ.', 'வோல்ட்டேஜ் இல்லை + பிரேக்கர் ஆன் → AVR ஃபால்ட், ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'elec', ic: '📉',
      s: t('LOW or FLUCTUATING voltage',
            'वोल्टेज कम या ऊपर-नीचे',
            'வோல்ட்டேஜ் குறைவு அல்லது ஏற்ற-இறக்கம்'),
      c: [ t('AVR fault / setting', 'AVR खराब/सेटिंग', 'AVR பழுது/செட்டிங்'),
           t('Wrong engine speed (frequency)', 'इंजन स्पीड गलत (फ्रीक्वेंसी)', 'இன்ஜின் ஸ்பீடு தவறு (ஃப்ரீக்வென்சி)'),
           t('Loose connection / unbalanced load', 'कनेक्शन ढीला / लोड अनबैलेंस', 'கனெக்‌ஷன் லூஸ் / லோடு அன்பேலன்ஸ்') ],
      st: [ t('Check frequency — 50 Hz needs 1500 rpm.', 'फ्रीक्वेंसी देखो — 50Hz के लिए 1500 rpm.', 'ஃப்ரீக்வென்சி பார்க்கவும் — 50Hz க்கு 1500 rpm.'),
            t('Check & tighten all load connections.', 'सारे लोड कनेक्शन कसो.', 'அனைத்து லோடு கனெக்‌ஷன்களையும் இறுக்கவும்.'),
            t('Balance the load across the 3 phases.', 'लोड को 3 फेज में बराबर बांटो.', 'லோடை 3 ஃபேஸில் சமமாக பிரிக்கவும்.'),
            t('Still unstable → AVR adjust/replace, call office.', 'फिर भी अनस्टेबल → AVR, ऑफिस बताओ.', 'இன்னும் சரியில்லை → AVR, ஆபீசுக்கு தெரிவிக்கவும்.') ] },

    { cat: 'elec', ic: '⚠️',
      s: t('OVERLOAD / breaker keeps tripping',
            'ओवरलोड / ब्रेकर बार-बार ट्रिप',
            'ஓவர்லோடு / பிரேக்கர் மீண்டும் ட்ரிப்'),
      c: [ t('Load more than generator capacity', 'लोड जेनरेटर क्षमता से ज्यादा', 'லோடு ஜெனரேட்டர் திறனை விட அதிகம்'),
           t('Short circuit in the load/cable', 'लोड/केबल में शॉर्ट सर्किट', 'லோடு/கேபிளில் ஷார்ட் சர்க்யூட்'),
           t('Unbalanced phases', 'फेज अनबैलेंस', 'ஃபேஸ் அன்பேலன்ஸ்') ],
      st: [ t('Reduce / disconnect some load, then reset breaker.', 'कुछ लोड कम/हटाओ, फिर ब्रेकर रीसेट करो.', 'சில லோடை குறைத்து/நீக்கி, பிரேக்கரை ரீசெட் செய்யவும்.'),
            t('Trips again with no load → check cable for short.', 'बिना लोड भी ट्रिप → केबल में शॉर्ट देखो.', 'லோடு இல்லாமலும் ட்ரிப் → கேபிளில் ஷார்ட் பார்க்கவும்.'),
            t('Measure current on each phase — balance them.', 'हर फेज का करंट नापो — बराबर करो.', 'ஒவ்வொரு ஃபேஸ் கரண்ட்டையும் அளந்து சமப்படுத்தவும்.') ] },

    { cat: 'elec', ic: '🔌',
      s: t('BATTERY not charging / charge warning',
            'बैटरी चार्ज नहीं / चार्ज वॉर्निंग',
            'பேட்டரி சார்ஜ் ஆகவில்லை / சார்ஜ் எச்சரிக்கை'),
      c: [ t('Loose / broken charging-alternator belt', 'चार्जिंग अल्टरनेटर बेल्ट ढीली/टूटी', 'சார்ஜிங் ஆல்டர்நேட்டர் பெல்ட் லூஸ்/அறுந்து'),
           t('Faulty charging alternator', 'चार्जिंग अल्टरनेटर खराब', 'சார்ஜிங் ஆல்டர்நேட்டர் பழுது'),
           t('Bad battery / loose connection', 'बैटरी खराब / कनेक्शन ढीला', 'பேட்டரி பழுது / கனெக்‌ஷன் லூஸ்') ],
      st: [ t('Check the charging-alternator belt is tight.', 'चार्जिंग बेल्ट टाइट है देखो.', 'சார்ஜிங் பெல்ட் டைட்டாக உள்ளதா பார்க்கவும்.'),
            t('Engine running — battery should read 13.8–14.4 V.', 'इंजन चलते — बैटरी 13.8–14.4V दिखनी चाहिए.', 'இன்ஜின் ஓடும்போது — பேட்டரி 13.8–14.4V காட்ட வேண்டும்.'),
            t('Clean & tighten battery terminals.', 'टर्मिनल साफ करके कसो.', 'டெர்மினலை சுத்தம் செய்து இறுக்கவும்.'),
            t('No charge voltage → alternator fault, call office.', 'चार्ज वोल्टेज नहीं → अल्टरनेटर फॉल्ट.', 'சார்ஜ் வோல்ட்டேஜ் இல்லை → ஆல்டர்நேட்டர் பழுது.') ] },

    { cat: 'elec', ic: '🖥️',
      s: t('Controller shows FAULT / warning light',
            'कंट्रोलर पर फॉल्ट / वॉर्निंग लाइट',
            'கன்ட்ரோலரில் ஃபால்ட் / எச்சரிக்கை விளக்கு'),
      c: [ t('A sensor or protection has tripped', 'कोई सेंसर/प्रोटेक्शन ट्रिप', 'ஏதோ சென்சார்/ப்ரொடெக்‌ஷன் ட்ரிப்'),
           t('Low oil / high temp / overspeed etc.', 'लो ऑयल / हाई टेम्प / ओवरस्पीड आदि', 'லோ ஆயில் / ஹை டெம்ப் / ஓவர்ஸ்பீடு') ],
      st: [ t('Read the exact fault text/code on the screen.', 'स्क्रीन पर फॉल्ट का टेक्स्ट/कोड पढ़ो.', 'ஸ்கிரீனில் ஃபால்ட் டெக்ஸ்ட்/கோடை படிக்கவும்.'),
            t('Fix the cause (oil, coolant, fuel) first.', 'पहले कारण ठीक करो (ऑयल/कूलेंट/फ्यूल).', 'முதலில் காரணத்தை சரிசெய்யவும் (ஆயில்/கூலண்ட்/ஃபியூல்).'),
            t('Then RESET the controller & restart.', 'फिर कंट्रोलर रीसेट करके स्टार्ट करो.', 'பிறகு கன்ட்ரோலரை ரீசெட் செய்து ஸ்டார்ட் செய்யவும்.'),
            t('Unknown code → photo it & send to office.', 'कोड समझ न आए → फोटो भेजो ऑफिस.', 'கோடு புரியவில்லை → போட்டோ எடுத்து ஆபீசுக்கு அனுப்பவும்.') ] },

    { cat: 'elec', ic: '⚡',
      s: t('EARTH fault / electric shock risk — SAFETY',
            'अर्थ फॉल्ट / करंट लगने का खतरा — सेफ्टी',
            'எர்த் ஃபால்ட் / ஷாக் அபாயம் — பாதுகாப்பு'),
      c: [ t('Insulation failure / damaged cable', 'इंसुलेशन खराब / केबल डैमेज', 'இன்சுலேஷன் பழுது / கேபிள் சேதம்'),
           t('Earthing missing or loose', 'अर्थिंग नहीं/ढीली', 'எர்த்திங் இல்லை/லூஸ்') ],
      st: [ t('STOP the generator & switch OFF the breaker first.', 'पहले जेनरेटर बंद करो व ब्रेकर ऑफ करो.', 'முதலில் ஜெனரேட்டரை நிறுத்தி பிரேக்கரை ஆஃப் செய்யவும்.'),
            t('Do NOT touch the body with wet hands.', 'गीले हाथ से बॉडी मत छुओ.', 'ஈரக் கையால் பாடியை தொட வேண்டாம்.'),
            t('Check earth connection is tight to the earth rod.', 'अर्थ कनेक्शन अर्थ रॉड से टाइट है देखो.', 'எர்த் கனெக்‌ஷன் எர்த் ராடுடன் இறுக்கமாக உள்ளதா பார்க்கவும்.'),
            t('Call office before using — do not take risk.', 'इस्तेमाल से पहले ऑफिस बताओ — रिस्क मत लो.', 'பயன்படுத்தும் முன் ஆபீசுக்கு தெரிவிக்கவும் — ரிஸ்க் எடுக்க வேண்டாம்.') ] }
  ];

  var UI = {
    title: t('Troubleshooting Guide', 'ट्रबलशूटिंग गाइड', 'ட்ரபிள்ஷூட்டிங் கைடு'),
    sub: t('Find the problem → follow the steps', 'समस्या ढूंढो → स्टेप्स फॉलो करो', 'சிக்கலை கண்டறியவும் → ஸ்டெப்களை பின்பற்றவும்'),
    back: t('‹ Back to jobs', '‹ कामों पर वापस', '‹ வேலைகளுக்கு திரும்பு'),
    mech: t('⚙️ Mechanical / Engine', '⚙️ मैकेनिकल / इंजन', '⚙️ மெக்கானிக்கல் / இன்ஜின்'),
    elec: t('⚡ Electrical', '⚡ इलेक्ट्रिकल', '⚡ எலக்ட்ரிக்கல்'),
    causes: t('Likely cause', 'संभावित कारण', 'சாத்தியமான காரணம்'),
    steps: t('What to do — step by step', 'क्या करें — स्टेप बाय स्टेप', 'என்ன செய்வது — படிப்படியாக'),
    safety: t('⚠️ Safety first: for any electrical fault, STOP the generator & switch off the breaker before touching. Wear your PPE.',
              '⚠️ सेफ्टी पहले: किसी भी इलेक्ट्रिकल फॉल्ट में, छूने से पहले जेनरेटर बंद करो व ब्रेकर ऑफ करो. PPE पहनो.',
              '⚠️ பாதுகாப்பு முதலில்: எந்த எலக்ட்ரிக்கல் ஃபால்ட்டிற்கும், தொடுவதற்கு முன் ஜெனரேட்டரை நிறுத்தி பிரேக்கரை ஆஃப் செய்யவும். PPE அணியவும்.'),
    callout: t('Can’t fix it? Tap "Report breakdown" on the job, or call the office.',
               'ठीक न हो? जॉब पर "Report breakdown" दबाओ या ऑफिस को कॉल करो.',
               'சரிசெய்ய முடியவில்லையா? ஜாபில் "Report breakdown" அழுத்தவும் அல்லது ஆபீசுக்கு கால் செய்யவும்.')
  };

  var LANGS = [ ['en', 'EN'], ['hi', 'हिंदी'], ['ta', 'தமிழ்'] ];
  function getLang() { try { return localStorage.getItem('techTroubleLang') || 'en'; } catch (e) { return 'en'; } }
  function setLang(l) { try { localStorage.setItem('techTroubleLang', l); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function ensureStyle() {
    if (document.getElementById('dtsStyle')) return;
    var st = document.createElement('style'); st.id = 'dtsStyle';
    st.textContent =
      '.dts-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}' +
      '.dts-back{background:#1a2634;border:1px solid rgba(255,255,255,.12);color:#cfe0f0;border-radius:11px;padding:8px 13px;font-size:14px;font-weight:700;cursor:pointer}' +
      '.dts-lang{margin-left:auto;display:flex;gap:4px;background:#121a24;border:1px solid rgba(255,255,255,.1);border-radius:11px;padding:4px}' +
      '.dts-lang button{background:none;border:none;color:#8b98a8;font-size:13px;font-weight:800;padding:6px 11px;border-radius:8px;cursor:pointer}' +
      '.dts-lang button.on{background:#f4a83a;color:#1a1300}' +
      '.dts-h1{font-size:21px;font-weight:900;color:#fff;margin:2px 0}' +
      '.dts-sub{color:#8b98a8;font-size:13px;margin-bottom:12px}' +
      '.dts-safety{background:rgba(240,101,90,.12);border:1px solid rgba(240,101,90,.4);color:#ffb0a6;border-radius:13px;padding:11px 13px;font-size:13px;line-height:1.5;margin-bottom:14px}' +
      '.dts-cat{font-size:13px;font-weight:900;letter-spacing:.02em;color:#fff;margin:16px 0 9px;padding-bottom:5px;border-bottom:2px solid rgba(255,255,255,.14)}' +
      '.dts-item{background:#141c26;border:1px solid rgba(255,255,255,.08);border-radius:14px;margin-bottom:9px;overflow:hidden}' +
      '.dts-head{display:flex;align-items:center;gap:11px;padding:13px 14px;cursor:pointer}' +
      '.dts-ic{width:38px;height:38px;flex:0 0 auto;border-radius:11px;background:#0e1620;display:grid;place-items:center;font-size:19px}' +
      '.dts-s{font-size:14.5px;font-weight:700;color:#eef3f7;line-height:1.35;flex:1}' +
      '.dts-chev{color:#5f6b78;font-size:15px;transition:transform .2s}' +
      '.dts-item.open .dts-chev{transform:rotate(90deg)}' +
      '.dts-body{display:none;padding:2px 14px 14px;border-top:1px solid rgba(255,255,255,.07)}' +
      '.dts-item.open .dts-body{display:block}' +
      '.dts-lab{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#f4a83a;font-weight:800;margin:12px 0 6px}' +
      '.dts-c{display:flex;gap:8px;align-items:flex-start;color:#c3cedb;font-size:13.5px;line-height:1.5;margin-bottom:5px}' +
      '.dts-c .d{color:#f0655a;font-weight:900;flex:0 0 auto}' +
      '.dts-step{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.5;color:#eef3f7;margin-bottom:8px}' +
      '.dts-step .n{width:23px;height:23px;flex:0 0 auto;border-radius:50%;background:#1668d6;color:#fff;display:grid;place-items:center;font-size:12px;font-weight:800;margin-top:1px}' +
      '.dts-note{background:#0e1620;border:1px dashed rgba(255,255,255,.18);border-radius:12px;padding:11px 13px;color:#9fb0c0;font-size:13px;margin-top:14px;line-height:1.5}';
    document.head.appendChild(st);
  }

  function render(el, onBack) {
    ensureStyle();
    var L = getLang();
    function tr(o) { return esc(o[L] || o.en); }
    var h = '';
    h += '<div class="dts-top">';
    h += '<button class="dts-back" id="dtsBack">' + tr(UI.back) + '</button>';
    h += '<div class="dts-lang">' + LANGS.map(function (p) { return '<button data-l="' + p[0] + '" class="' + (p[0] === L ? 'on' : '') + '">' + p[1] + '</button>'; }).join('') + '</div>';
    h += '</div>';
    h += '<div class="dts-h1">' + tr(UI.title) + '</div>';
    h += '<div class="dts-sub">' + tr(UI.sub) + '</div>';
    h += '<div class="dts-safety">' + tr(UI.safety) + '</div>';

    ['mech', 'elec'].forEach(function (cat) {
      h += '<div class="dts-cat">' + tr(cat === 'mech' ? UI.mech : UI.elec) + '</div>';
      DATA.forEach(function (it, i) {
        if (it.cat !== cat) return;
        h += '<div class="dts-item" data-i="' + i + '">';
        h += '<div class="dts-head"><div class="dts-ic">' + it.ic + '</div><div class="dts-s">' + tr(it.s) + '</div><div class="dts-chev">▶</div></div>';
        h += '<div class="dts-body">';
        h += '<div class="dts-lab">' + tr(UI.causes) + '</div>';
        it.c.forEach(function (c) { h += '<div class="dts-c"><span class="d">•</span><span>' + tr(c) + '</span></div>'; });
        h += '<div class="dts-lab">' + tr(UI.steps) + '</div>';
        it.st.forEach(function (s, n) { h += '<div class="dts-step"><span class="n">' + (n + 1) + '</span><span>' + tr(s) + '</span></div>'; });
        h += '</div></div>';
      });
    });
    h += '<div class="dts-note">' + tr(UI.callout) + '</div>';
    el.innerHTML = h;

    el.querySelector('#dtsBack').addEventListener('click', function () { if (typeof onBack === 'function') onBack(); });
    el.querySelectorAll('.dts-lang button').forEach(function (b) {
      b.addEventListener('click', function () { setLang(b.getAttribute('data-l')); render(el, onBack); });
    });
    el.querySelectorAll('.dts-item .dts-head').forEach(function (hd) {
      hd.addEventListener('click', function () { hd.parentNode.classList.toggle('open'); });
    });
  }

  window.DeluxeTroubleshoot = { open: render, data: DATA };
})();
