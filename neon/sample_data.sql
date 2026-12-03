-- Data contoh kamar (opsional): jalankan  npm run db:setup -- --sample

-- >>>>>>>>>> supabase/sample_data_50_rooms.sql <<<<<<<<<<
-- ============================================================
-- SAMPLE DATA: 3 Tipe Kamar + 50 Kamar (Lantai 1-4)
-- Jalankan SEKALI di Supabase SQL Editor. Angka rate & nomor kamar
-- silakan sesuaikan dulu sebelum Run kalau mau beda dari contoh ini.
-- ============================================================

-- 1. Tipe Kamar
insert into room_types (name, base_rate, description) values
  ('TWN', 350000, 'Twin Room - 2 single beds'),
  ('DBL', 400000, 'Double Room - 1 double bed'),
  ('SGL', 300000, 'Single Room - 1 single bed');

-- 2. 50 Kamar (Lantai 1: 101-113, Lantai 2: 201-213, Lantai 3: 301-312, Lantai 4: 401-412)
insert into rooms (room_number, room_type_id, floor, status)
select room_number, (select id from room_types where name = room_type), floor, 'vacant_clean'
from (values
  -- Lantai 1 (13 kamar)
  ('101','TWN','1'), ('102','DBL','1'), ('103','DBL','1'), ('104','SGL','1'), ('105','TWN','1'),
  ('106','DBL','1'), ('107','DBL','1'), ('108','TWN','1'), ('109','SGL','1'), ('110','DBL','1'),
  ('111','DBL','1'), ('112','TWN','1'), ('113','DBL','1'),
  -- Lantai 2 (13 kamar)
  ('201','DBL','2'), ('202','TWN','2'), ('203','DBL','2'), ('204','SGL','2'), ('205','DBL','2'),
  ('206','TWN','2'), ('207','DBL','2'), ('208','DBL','2'), ('209','SGL','2'), ('210','TWN','2'),
  ('211','DBL','2'), ('212','DBL','2'), ('213','TWN','2'),
  -- Lantai 3 (12 kamar)
  ('301','DBL','3'), ('302','DBL','3'), ('303','TWN','3'), ('304','SGL','3'), ('305','DBL','3'),
  ('306','TWN','3'), ('307','DBL','3'), ('308','DBL','3'), ('309','SGL','3'), ('310','TWN','3'),
  ('311','DBL','3'), ('312','DBL','3'),
  -- Lantai 4 (12 kamar)
  ('401','TWN','4'), ('402','DBL','4'), ('403','DBL','4'), ('404','SGL','4'), ('405','TWN','4'),
  ('406','DBL','4'), ('407','DBL','4'), ('408','SGL','4'), ('409','TWN','4'), ('410','DBL','4'),
  ('411','DBL','4'), ('412','TWN','4')
) as t(room_number, room_type, floor);

-- Cek hasilnya
select room_type_id is null as tipe_tidak_ketemu, count(*) from rooms group by 1;
select count(*) as total_kamar from rooms;

-- >>>>>>>>>> supabase/sample_data_6_more_rooms.sql <<<<<<<<<<
-- Tambahan 6 kamar (Lantai 4) untuk melengkapi jadi 56 kamar total
insert into rooms (room_number, room_type_id, floor, status)
select room_number, (select id from room_types where name = room_type), floor, 'vacant_clean'
from (values
  ('413','DBL','4'), ('414','TWN','4'), ('415','DBL','4'),
  ('416','SGL','4'), ('417','DBL','4'), ('418','TWN','4')
) as t(room_number, room_type, floor);

-- Cek total sekarang
select count(*) as total_kamar from rooms;
