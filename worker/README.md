# Roman Urdu converter setup (ek dafa)
1. https://aistudio.google.com se Gemini API key banayein.
2. https://dash.cloudflare.com > Workers & Pages > Create > Worker. Naam: toolnest-translate.
3. "Edit code" mein translator.js ka poora code paste karke Deploy karein.
4. Worker > Settings > Variables and Secrets > Add > Secret: GEMINI_API_KEY = aap ki key.
5. Worker ka URL tools/roman-urdu-converter/config.js mein likh kar upload karein.

Zaroori baatein
- Key kabhi site ke code ya GitHub mein na daalein.
- Model badalna ho to variable MODEL set karein (default gemini-3.8-flash).
- Origin check sirf doosri websites ko rokta hai, script se request koi bhi bhej sakta hai.
  Rate limit ke liye wrangler config mein LIMITER naam ka rate limiting binding lagayein.
- Free tier ki limits aur data use ki shartein Google AI Studio mein check karein.
