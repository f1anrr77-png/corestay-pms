-- Tambahan 6 kamar (Lantai 4) untuk melengkapi jadi 56 kamar total
insert into rooms (room_number, room_type_id, floor, status)
select room_number, (select id from room_types where name = room_type), floor, 'vacant_clean'
from (values
  ('413','DBL','4'), ('414','TWN','4'), ('415','DBL','4'),
  ('416','SGL','4'), ('417','DBL','4'), ('418','TWN','4')
) as t(room_number, room_type, floor);

-- Cek total sekarang
select count(*) as total_kamar from rooms;
