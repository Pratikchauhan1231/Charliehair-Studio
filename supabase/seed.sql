-- ==============================================================================
-- CHARLIE HAIR STUDIO - SUPABASE SEED DATA
-- ==============================================================================

-- 1. Working Hours (Open Everyday 9:00 AM - 9:00 PM)
INSERT INTO working_hours (day_of_week, day_name, open_time, close_time, is_closed) VALUES
  (0, 'Sunday', '09:00:00', '21:00:00', false),
  (1, 'Monday', '09:00:00', '21:00:00', false),
  (2, 'Tuesday', '09:00:00', '21:00:00', false),
  (3, 'Wednesday', '09:00:00', '21:00:00', false),
  (4, 'Thursday', '09:00:00', '21:00:00', false),
  (5, 'Friday', '09:00:00', '21:00:00', false),
  (6, 'Saturday', '09:00:00', '21:00:00', false)
ON CONFLICT (day_of_week) DO NOTHING;

-- 2. Hair Artists
INSERT INTO barbers (id, name, client_type, image, available_days) VALUES
  ('b-akshay', 'Akshay Bavaliya', 'men', '/images/barbers/akshay.jpg', ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
  ('b-jigar', 'Jigar Solanki', 'unisex', '/images/barbers/jigar.jpg', ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
  ('b-parth', 'Parth Solanki', 'unisex', '/images/barbers/parth.jpg', ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
  ('b-hetal', 'Hetal Jigar Solanki', 'women', '/images/barbers/hetal.jpg', ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  client_type = EXCLUDED.client_type,
  image = EXCLUDED.image;

-- 3. Complete Services Catalog (All 50 Treatments)
INSERT INTO services (id, name, category, category_label, price, duration, description, popular, gender) VALUES
  ('m-haircut', 'Haircut (Men)', 'haircut_men', 'Men''s Hair & Grooming', 400, 30, 'Classic or modern cut tailored to your facial structure, finished with styling.', true, 'men'),
  ('m-beard', 'Beard Grooming & Shape', 'haircut_men', 'Men''s Hair & Grooming', 200, 20, 'Precision beard shaping, edge trimming, and conditioning oil application.', true, 'men'),
  ('m-hairwash-styling', 'Hair Wash + Styling', 'haircut_men', 'Men''s Hair & Grooming', 250, 20, 'Invigorating cleanse with premium shampoo followed by blow dry & styling.', false, 'men'),
  ('m-haircut-director', 'Haircut with Creative Director', 'haircut_men', 'Men''s Hair & Grooming', 450, 40, 'Master haircut with personalized style consultation by our senior director.', true, 'men'),
  ('m-chem-majirel', 'Hair Color [Majirel]', 'chemical_men', 'Men''s Chemical & Color', 1100, 45, 'L''Oréal Majirel rich permanent hair color coverage.', false, 'men'),
  ('m-chem-inoa', 'Hair Color [INOA Ammonia-Free]', 'chemical_men', 'Men''s Chemical & Color', 1200, 45, 'Ammonia-free luxury oil-delivery system hair coloring.', false, 'men'),
  ('m-chem-moustache', 'Moustache Color', 'chemical_men', 'Men''s Chemical & Color', 250, 15, 'Even moustache color touch-up with skin-safe dye.', false, 'men'),
  ('m-chem-beard', 'Beard Color', 'chemical_men', 'Men''s Chemical & Color', 550, 20, 'Full natural beard color to eliminate grays.', false, 'men'),
  ('m-chem-highlights', 'Hair Highlights', 'chemical_men', 'Men''s Chemical & Color', 2500, 60, 'Artistic foil highlights customized for modern men''s cuts.', false, 'men'),
  ('m-chem-smoothing', 'Hair Smoothing', 'chemical_men', 'Men''s Chemical & Color', 3000, 90, 'Silk straight finish removing unmanageable frizz.', false, 'men'),
  ('m-chem-keratin', 'Brazilian Keratin Treatment', 'chemical_men', 'Men''s Chemical & Color', 4000, 90, 'Deep restorative protein treatment giving smooth, healthy, glossy locks.', true, 'men'),
  ('rel-head-massage', 'Traditional Head Massage', 'relaxing_men', 'Relaxation & Spa', 450, 25, 'Soothing acupressure head massage relieving mental tension and promoting circulation.', false, 'unisex'),
  ('rel-head-wash', 'Head Massage (Incl. Wash)', 'relaxing_men', 'Relaxation & Spa', 550, 35, 'Deep relaxing massage followed by clarifying wash and blast dry.', false, 'unisex'),
  ('rel-dandruff', 'Dandruff Treatment Spa', 'relaxing_men', 'Relaxation & Spa', 1500, 45, 'Clinical anti-dandruff scalp exfoliator and soothing serum infusion.', false, 'unisex'),
  ('rel-loreal-spa', 'L''Oréal Hair Spa', 'relaxing_men', 'Relaxation & Spa', 1000, 45, 'Nourishing creambath massage and steam bath for dehydrated hair.', false, 'unisex'),
  ('rel-premium-spa', 'Premium Hair Spa', 'relaxing_men', 'Relaxation & Spa', 1500, 50, 'Intense moisture repair treatment with ampoule booster.', false, 'unisex'),
  ('rel-body-massage', 'Full Body Massage (45 Mins)', 'relaxing_men', 'Relaxation & Spa', 1500, 45, 'Relaxing muscle-relief massage by professional masseur.', true, 'unisex'),
  ('m-wax-chest', 'Chest Grooming (Wax / Trimmer)', 'waxing_men', 'Men''s Waxing & Grooming', 500, 30, 'Choice of clean trimmer (₹500) or smooth wax (₹1700).', false, 'men'),
  ('m-wax-back', 'Back Grooming (Wax / Trimmer)', 'waxing_men', 'Men''s Waxing & Grooming', 500, 30, 'Choice of clean trimmer (₹500) or smooth wax (₹1700).', false, 'men'),
  ('m-wax-arms', 'Full Arms Grooming (Wax / Trimmer)', 'waxing_men', 'Men''s Waxing & Grooming', 400, 25, 'Trimmer (₹400) or full waxing (₹1200).', false, 'men'),
  ('f-haircut', 'Female Haircut & Styling', 'female_hair', 'Women''s Hair Care', 800, 45, 'Precision haircut tailored to length and texture with styling blowdry.', true, 'women'),
  ('f-haircut-director', 'Director Haircut (Female)', 'female_hair', 'Women''s Hair Care', 1000, 50, 'Signature transformation cut by our creative director.', false, 'women'),
  ('f-blowdry-wash', 'Blowdry with Hair Wash', 'female_hair', 'Women''s Hair Care', 600, 35, 'Luxurious hair wash and voluminous salon blowdry.', false, 'women'),
  ('f-ironing-tongs', 'Hair Ironing / Tongs Styling', 'female_hair', 'Women''s Hair Care', 1200, 40, 'Pin-straight sleek ironed finish or glamorous wavy curling tongs.', false, 'women'),
  ('f-nashi-spa', 'Nashi Argan Luxury Spa', 'female_relaxing', 'Women''s Luxury Treatments', 3000, 60, 'Exclusive Italian Nashi Argan organic hair restoration spa.', true, 'women'),
  ('f-nashi-filler', 'Nashi Filler Therapy', 'female_relaxing', 'Women''s Luxury Treatments', 3500, 75, 'Deep collagen and phyto-stem cells restorative therapy.', false, 'women'),
  ('f-balayage', 'Balayage / Global Highlights', 'female_chemical', 'Women''s Chemical & Color', 7000, 120, 'Sun-kissed hand-painted balayage or seamless full global dimension.', true, 'women'),
  ('f-botox-keratin', 'Hair Botox / Brazilian Keratin', 'female_chemical', 'Women''s Chemical & Color', 7000, 120, 'Ultimate anti-aging hair botox smoothing therapy for frizz-free sheen.', false, 'women'),
  ('sk-basic-clean', 'Basic Clean Up', 'skin_care', 'Skin Care & Facials', 1200, 35, 'Exfoliation, steam, blackhead removal, and refreshing pack.', false, 'unisex'),
  ('sk-advance-clean', 'Advance Clean Up', 'skin_care', 'Skin Care & Facials', 1500, 45, 'Deep pore ultrasonic cleanse with hydrating serum.', false, 'unisex'),
  ('sk-casmara-clean', 'Casmara Clean Up', 'skin_care', 'Skin Care & Facials', 2500, 50, 'Luxury Casmara algae peel-off cleansing protocol.', true, 'unisex'),
  ('fac-o3-plus', 'O3+ Professional Facial', 'facial', 'Skin Care & Facials', 3500, 60, 'Renowned radiant glow and skin brightening treatment.', true, 'unisex'),
  ('fac-casmara-premium', 'Casmara Premium Luxury Facial', 'facial', 'Skin Care & Facials', 5000, 75, 'Gold or antioxidant high-potency facial with custom peel-off mask.', true, 'unisex'),
  ('dtan-face-neck', 'Face & Neck D-Tan', 'dtan', 'D-Tan & Polishing', 600, 25, 'Instantly removes stubborn tan, pollution, and dullness.', true, 'unisex'),
  ('dtan-full-body', 'Full Body D-Tan', 'dtan', 'D-Tan & Polishing', 3000, 60, 'Complete tan removal treatment leaving whole body radiant.', false, 'unisex'),
  ('pol-full-body', 'Full Body Polishing', 'polishing_threading', 'D-Tan & Polishing', 4000, 75, 'Comprehensive body exfoliation, hydration, and glow buffing.', false, 'unisex'),
  ('mani-spa', 'Spa Manicure', 'manicure_pedicure', 'Nails & Hand/Foot Care', 1100, 35, 'Nail shaping, cuticle therapy, scrub, and massage cream.', false, 'unisex'),
  ('pedi-spa', 'Spa Pedicure', 'manicure_pedicure', 'Nails & Hand/Foot Care', 1300, 45, 'Foot soak, callus smoothing, invigorating scrub, and massage.', true, 'unisex'),
  ('pedi-reflexology', 'Foot Reflexology (20 Mins)', 'manicure_pedicure', 'Nails & Hand/Foot Care', 800, 20, 'Deep pressure point massage relieving foot fatigue.', false, 'unisex'),
  ('mu-party', 'Party Makeup', 'makeup', 'Bridal & Party Makeup', 3000, 60, 'Flawless evening glam makeup with skin prep.', false, 'women'),
  ('mu-groom', 'Groom Makeup (HD)', 'makeup', 'Bridal & Party Makeup', 2500, 45, 'High-definition camera-ready matte makeup for the groom.', true, 'men'),
  ('mu-bride-hd', 'Bride Makeup & Hair (HD)', 'makeup', 'Bridal & Party Makeup', 21000, 150, 'Complete signature HD bridal transformation with bridal hairstyling, lashes, and draping.', true, 'women'),
  ('pkg-groom-1', 'Groom Package (1 Sitting)', 'groom_package', 'Exclusive Packages', 5000, 120, 'Includes: Haircut, Beard Grooming, D-Tan, Facial, Manicure + Pedicure, Facemask (Regular ₹6,800).', true, 'men'),
  ('pkg-groom-2', 'Groom Package (2 Sittings)', 'groom_package', 'Exclusive Packages', 9000, 240, 'Pre-wedding & wedding day comprehensive care (Regular ₹13,600).', false, 'men'),
  ('pkg-bridal-1', 'Bridal Package (1 Sitting)', 'bridal_package', 'Exclusive Packages', 13900, 240, 'Includes: Body D-Tan, Body Polishing, Facial, Waxing, Haircut, Hairspa, Mani + Pedi, Threading, Facemask (Regular ₹19,860).', true, 'women'),
  ('pkg-bridal-2', 'Bridal Package (2 Sittings)', 'bridal_package', 'Exclusive Packages', 27000, 480, 'Full two-day ritual covering entire pre-wedding glow and transformation (Regular ₹39,720).', false, 'women'),
  ('pkg-combo-1', 'Annual Haircut Pass (Combo 1)', 'combo_memberships', 'Annual Memberships', 3800, 30, 'Avail 12 Haircuts for 1 Full Year (Male). Regular ₹4,800. Massive savings for regulars!', true, 'men'),
  ('pkg-combo-2', 'Silver Membership (Combo 2)', 'combo_memberships', 'Annual Memberships', 5000, 30, 'Spend ₹5,000 to enjoy ₹7,000 credit limit (30% off all services except chemical). 1 Year validity.', false, 'unisex'),
  ('pkg-combo-3', 'Gold Membership (Combo 3)', 'combo_memberships', 'Annual Memberships', 10000, 30, 'Spend ₹10,000 to enjoy ₹15,000 credit limit (33% off on all services). 1 Year validity.', true, 'unisex'),
  ('pkg-combo-4', 'Platinum VIP Membership (Combo 4)', 'combo_memberships', 'Annual Memberships', 15000, 30, 'Spend ₹15,000 to enjoy ₹25,000 credit limit (40% off on all services). 1 Year validity.', false, 'unisex')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  category_label = EXCLUDED.category_label,
  price = EXCLUDED.price,
  duration = EXCLUDED.duration,
  description = EXCLUDED.description,
  popular = EXCLUDED.popular,
  gender = EXCLUDED.gender;
