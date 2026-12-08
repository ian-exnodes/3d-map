// Legends of the HCMC master plan 2025–2050 drawings used by the "QH 2050" layer (#64).
// Colours are sampled from the legend swatches of the published JPG drawings (see scripts/plan2050/).

/** One legend entry of a drawing: the colour it is painted with and what it means. */
export interface Plan2050Class {
  /** Stable id, kebab-case ASCII (e.g. `urban`, `industrial`). */
  id: string;
  /** Vietnamese label as written in the drawing's legend (may be shortened). */
  label: string;
  /** Fill colour sampled from the legend swatch, 0–255. */
  rgb: [number, number, number];
  /** Other colours that also mean this class (other legend columns, hatch stripes). */
  alt?: [number, number, number][];
  /** Coarse group used for wording and colour in the panel (e.g. `urban`, `green`, `industry`, `water`). */
  group: string;
}

/** Drawing 15 "Sơ đồ định hướng sử dụng đất toàn thành phố". */
export const LANDUSE_CLASSES: Plan2050Class[] = [
  { id: 'city-centre', label: 'Khu trung tâm thành phố', rgb: [152, 71, 68], group: 'centre' },
  { id: 'subregional-centre', label: 'Khu trung tâm phân vùng', rgb: [207, 126, 123], group: 'centre' },
  { id: 'regional-centre', label: 'Khu trung tâm khu vực', rgb: [222, 110, 109], group: 'centre' },
  { id: 'urban', label: 'Khu vực đô thị', rgb: [255, 186, 134], alt: [[254, 187, 98], [245, 255, 157]], group: 'urban' },
  { id: 'rural', label: 'Khu vực nông thôn', rgb: [219, 235, 170], group: 'rural' },
  { id: 'urban-public-park', label: 'Khu vực đô thị - công viên công cộng', rgb: [111, 221, 0], group: 'green' },
  { id: 'eco-tourism-urban', label: 'Khu vực đô thị sinh thái, dịch vụ du lịch', rgb: [192, 255, 0], group: 'tourism' },
  { id: 'agri-rural-urban-reserve', label: 'Khu vực nông nghiệp và phát triển nông thôn - dự trữ phát triển đô thị và các khu chức năng', rgb: [190, 255, 127], group: 'agriculture' },
  { id: 'multi-function', label: 'Khu vực đa chức năng', rgb: [180, 238, 138], alt: [[246, 235, 142]], group: 'urban' },
  { id: 'golf-service', label: 'Khu phức hợp sân golf - dịch vụ', rgb: [252, 219, 236], group: 'service' },
  { id: 'multi-function-no-housing', label: 'Khu đa chức năng không có ở', rgb: [192, 241, 248], group: 'service' },
  { id: 'tourism-urban', label: 'Khu vực đô thị du lịch', rgb: [62, 229, 221], group: 'tourism' },
  { id: 'tourism', label: 'Khu du lịch', rgb: [254, 150, 229], group: 'tourism' },
  { id: 'industrial', label: 'Khu công nghiệp, cụm công nghiệp, khu chế xuất, kho tàng, logistics, bến bãi', rgb: [166, 126, 215], alt: [[129, 106, 248]], group: 'industry' },
  { id: 'industrial-urban', label: 'Khu vực đô thị công nghiệp, dịch vụ', rgb: [217, 182, 246], group: 'industry' },
  { id: 'hightech', label: 'Khu công nghệ cao, công nghệ số tập trung, nghiên cứu, đào tạo, dịch vụ', rgb: [117, 204, 198], group: 'tech' },
  { id: 'hightech-urban', label: 'Khu vực đô thị công nghệ cao, công nghệ số tập trung, nghiên cứu, đào tạo', rgb: [75, 175, 153], alt: [[128, 202, 128]], group: 'tech' },
  { id: 'eco-hightech-urban', label: 'Khu vực đô thị sinh thái, công nghệ cao, công nghiệp tiên tiến, y sinh, dịch vụ', rgb: [0, 112, 149], group: 'tech' },
  { id: 'sports-culture', label: 'Khu thể dục thể thao, văn hóa', rgb: [0, 184, 0], group: 'service' },
  { id: 'sports-culture-urban', label: 'Khu vực đô thị thể dục thể thao, văn hóa', rgb: [0, 255, 127], group: 'service' },
  { id: 'park-theme-mixed', label: 'Khu công viên công cộng, công viên chuyên đề, du lịch, dịch vụ, hỗn hợp, tôn giáo', rgb: [109, 221, 165], group: 'green' },
  { id: 'medical', label: 'Khu phức hợp y tế', rgb: [231, 0, 174], group: 'health' },
  { id: 'technical-infrastructure', label: 'Khu đầu mối hạ tầng kỹ thuật', rgb: [167, 183, 208], group: 'infrastructure' },
  { id: 'port', label: 'Khu vực cảng', rgb: [165, 172, 226], group: 'infrastructure' },
  { id: 'religious-heritage', label: 'Khu vực di tích tôn giáo', rgb: [185, 91, 1], group: 'heritage' },
  { id: 'urban-green-core', label: 'Khu vực cây xanh đô thị tập trung', rgb: [92, 183, 0], group: 'green' },
  { id: 'green-theme-park', label: 'Khu vực cây xanh, công viên chuyên đề', rgb: [28, 173, 70], group: 'green' },
  { id: 'special-green', label: 'Khu vực cây xanh chuyên dùng (cây xanh sinh thái, cây xanh cách ly...)', rgb: [0, 114, 27], group: 'green' },
  { id: 'agriculture', label: 'Khu vực nông nghiệp và phát triển nông thôn hoặc khu đất nông nghiệp có thể đan xen các chức năng phát triển đô thị', rgb: [169, 221, 147], group: 'agriculture' },
  { id: 'forestry', label: 'Khu vực lâm nghiệp', rgb: [81, 155, 58], group: 'forest' },
  { id: 'security-defence', label: 'Khu vực an ninh, quốc phòng', rgb: [108, 132, 84], group: 'security' },
  { id: 'water', label: 'Mặt nước', rgb: [46, 123, 177], group: 'water' },
];

/** Drawing 04 "Bản đồ đánh giá tổng hợp về đất xây dựng đô thị và nông thôn". */
export const BUILDABILITY_CLASSES: Plan2050Class[] = [
  { id: 'water-existing', label: 'Mặt nước hiện trạng', rgb: [63, 90, 169], group: 'water' },
  { id: 'built', label: 'Đất đã xây dựng', rgb: [246, 127, 35], group: 'built' },
  { id: 'favourable', label: 'Đất thuận lợi cho xây dựng', rgb: [248, 221, 116], alt: [[241, 206, 91], [250, 233, 136]], group: 'favourable' },
  { id: 'less-favourable', label: 'Đất ít thuận lợi cho xây dựng', rgb: [187, 220, 174], alt: [[100, 177, 100], [213, 233, 202]], group: 'less-favourable' },
  { id: 'unfavourable', label: 'Đất không thuận lợi cho xây dựng', rgb: [228, 236, 190], alt: [[180, 198, 125], [244, 247, 218]], group: 'unfavourable' },
  { id: 'restricted-defence-security', label: 'Đất quốc phòng, an ninh', rgb: [198, 219, 105], alt: [[187, 213, 70], [217, 229, 144]], group: 'restricted' },
  { id: 'restricted-forest', label: 'Đất rừng phòng hộ, rừng đặc dụng, rừng sản xuất', rgb: [157, 208, 135], group: 'restricted' },
];
