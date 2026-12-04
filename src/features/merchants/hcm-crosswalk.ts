import { fold } from "../import/axio.ts";

// The grouped entries below follow the numbered clauses of Resolution 1685/NQ-UBTVQH15.
// A multi-district entry cannot be resolved from the new ward alone.
export const crosswalkVersion = "vn-2025-v2.3";
export const crosswalkSource = "1685/NQ-UBTVQH15";
const groups: readonly [string, string][] = [
  ["Quận 1", "Sài Gòn|Tân Định|Bến Thành|Cầu Ông Lãnh"],
  ["Quận 3", "Bàn Cờ|Xuân Hòa|Nhiêu Lộc"],
  ["Quận 4", "Xóm Chiếu|Khánh Hội|Vĩnh Hội"],
  ["Quận 5", "Chợ Quán|An Đông|Chợ Lớn"],
  ["Quận 6", "Bình Tây|Bình Tiên|Phú Lâm"],
  ["Quận 7", "Tân Thuận|Phú Thuận|Tân Mỹ|Tân Hưng"],
  ["Quận 8", "Chánh Hưng|Phú Định"],
  ["Quận 10", "Diên Hồng|Vườn Lài|Hòa Hưng"],
  ["Quận 11", "Minh Phụng|Bình Thới|Hòa Bình|Phú Thọ"],
  ["Quận 12", "Đông Hưng Thuận|Trung Mỹ Tây|Tân Thới Hiệp|Thới An|An Phú Đông"],
  ["Quận Bình Tân", "An Lạc|Bình Tân|Bình Trị Đông"],
  [
    "Quận Bình Thạnh",
    "Gia Định|Bình Thạnh|Bình Lợi Trung|Thạnh Mỹ Tây|Bình Quới",
  ],
  [
    "Quận Gò Vấp",
    "Hạnh Thông|An Nhơn|Gò Vấp|An Hội Đông|Thông Tây Hội|An Hội Tây",
  ],
  ["Quận Phú Nhuận", "Đức Nhuận|Cầu Kiệu|Phú Nhuận"],
  [
    "Quận Tân Bình",
    "Tân Sơn Hòa|Tân Sơn Nhất|Tân Hòa|Bảy Hiền|Tân Bình|Tân Sơn",
  ],
  ["Quận Tân Phú", "Tây Thạnh|Tân Sơn Nhì|Phú Thọ Hòa|Tân Phú|Phú Thạnh"],
  [
    "Thành phố Thủ Đức",
    "Hiệp Bình|Thủ Đức|Tam Bình|Linh Xuân|Tăng Nhơn Phú|Long Bình|Long Phước|Long Trường|Cát Lái|Bình Trưng|Phước Long|An Khánh",
  ],
  ["Thành phố Dĩ An", "Đông Hòa|Dĩ An|Tân Đông Hiệp"],
  ["Thành phố Thuận An", "An Phú|Bình Hòa|Lái Thiêu|Thuận An|Thuận Giao"],
  ["Thành phố Thủ Dầu Một", "Thủ Dầu Một|Phú Lợi|Chánh Hiệp|Bình Dương"],
  ["Thành phố Bến Cát", "Hòa Lợi|Thới Hòa"],
  ["Thành phố Tân Uyên", "Tân Uyên|Tân Hiệp|Tân Khánh"],
  ["Thành phố Vũng Tàu", "Vũng Tàu|Tam Thắng|Rạch Dừa|Phước Thắng|Long Sơn"],
  ["Thành phố Bà Rịa", "Long Hương|Bà Rịa|Tam Long"],
  ["Thành phố Phú Mỹ", "Tân Hải|Tân Phước|Phú Mỹ|Tân Thành|Châu Pha"],
  ["Huyện Bình Chánh", "Vĩnh Lộc|Bình Lợi|Bình Chánh|Hưng Long"],
  ["Huyện Cần Giờ", "Bình Khánh|An Thới Đông|Cần Giờ|Thạnh An"],
  [
    "Huyện Củ Chi",
    "Củ Chi|Tân An Hội|Thái Mỹ|An Nhơn Tây|Nhuận Đức|Phú Hòa Đông|Bình Mỹ",
  ],
  ["Huyện Hóc Môn", "Đông Thạnh|Hóc Môn|Xuân Thới Sơn|Bà Điểm"],
  ["Huyện Nhà Bè", "Nhà Bè|Hiệp Phước"],
  ["Huyện Bắc Tân Uyên", "Thường Tân|Bắc Tân Uyên"],
  ["Huyện Phú Giáo", "Phú Giáo|Phước Hòa|Phước Thành|An Long"],
  ["Huyện Bàu Bàng", "Trừ Văn Thố|Bàu Bàng"],
  ["Huyện Dầu Tiếng", "Long Hòa|Thanh An|Dầu Tiếng|Minh Thạnh"],
  ["Huyện Long Đất", "Long Hải|Long Điền|Phước Hải|Đất Đỏ"],
  ["Huyện Châu Đức", "Nghĩa Thành|Ngãi Giao|Kim Long|Châu Đức|Bình Giã"],
  [
    "Huyện Xuyên Mộc",
    "Xuân Sơn|Hồ Tràm|Xuyên Mộc|Hòa Hội|Bàu Lâm|Hòa Hiệp|Bình Châu",
  ],
  ["Huyện Côn Đảo", "Côn Đảo"],
];
export const previousDistricts = new Map<string, readonly string[]>(
  groups.flatMap(([district, wards]) =>
    wards.split("|").map((ward) => [fold(ward), [district]] as const),
  ),
);
previousDistricts.set("binh phu", ["Quận 6", "Quận 8"]);
previousDistricts.set("tan nhut", ["Huyện Bình Chánh", "Quận 8"]);
previousDistricts.set("binh hung", ["Huyện Bình Chánh", "Quận 8"]);
previousDistricts.set("binh dong", ["Quận 8", "Huyện Bình Chánh"]);
previousDistricts.set("tan tao", ["Quận Bình Tân", "Huyện Bình Chánh"]);
previousDistricts.set("binh hung hoa", ["Quận Bình Tân", "Quận Tân Phú"]);
previousDistricts.set("phu an", ["Thành phố Thủ Dầu Một", "Thành phố Bến Cát"]);
previousDistricts.set("tay nam", ["Thành phố Bến Cát", "Huyện Dầu Tiếng"]);
previousDistricts.set("long nguyen", ["Thành phố Bến Cát", "Huyện Bàu Bàng"]);
previousDistricts.set("ben cat", ["Thành phố Bến Cát", "Huyện Bàu Bàng"]);
previousDistricts.set("chanh phu hoa", ["Thành phố Bến Cát", "Huyện Bàu Bàng"]);
previousDistricts.set("vinh tan", ["Thành phố Tân Uyên", "Huyện Bắc Tân Uyên"]);
previousDistricts.set("binh co", ["Thành phố Tân Uyên", "Huyện Bắc Tân Uyên"]);
previousDistricts.set("tan vinh loc", ["Huyện Bình Chánh", "Quận Bình Tân"]);

// The former wards below are incorporated in full, as specified in clauses 42–46.
export const binhThanhWardChanges = new Map<string, string>(
  [
    ["Gia Định", "1|2|7|17"],
    ["Bình Thạnh", "12|14|26"],
    ["Bình Lợi Trung", "5|11|13"],
    ["Thạnh Mỹ Tây", "19|22|25"],
    ["Bình Quới", "27|28"],
  ].flatMap(([current, previous]) =>
    previous.split("|").map((ward) => [ward, "Phường " + current] as const),
  ),
);
