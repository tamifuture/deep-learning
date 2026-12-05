type Point = readonly [number, number, number]
type View = { name: string; ref: string; source: string; position: Point; target: Point; fov: number; aspect: number }

// Local metres: front facade at z=0; positive z points towards the south plaza.
// These are fitted viewpoints, not surveyed camera poses. FOV is vertical.
export const views = {
  front: {
    name: '南广场中轴', ref: 'R002', source: 'https://news.imu.edu.cn/images/1_6.JPG',
    position: [0, 1.65, 159], target: [-2.2, 31.5, -10], fov: 50.25, aspect: 2204 / 1181,
  },
  shore: {
    name: '东南水岸斜视', ref: 'R005', source: 'https://news.imu.edu.cn/images/20200409165409.jpg',
    position: [124, 1.75, 116], target: [46.2, 16.1, 25], fov: 41.4, aspect: 800 / 600,
  },
  long: {
    name: '北侧步道看长立面 · 原墙段待定位', ref: 'R007', source: 'https://news.imu.edu.cn/images/1_7.JPG',
    // Phase 4 placed the former camera inside the mapped arts centre. Move it
    // along the old sightline onto the footpath in front of the building.
    position: [25, 1.75, -119.6], target: [-8, 16.5, -16], fov: 55, aspect: 1496 / 787,
  },
  detail: {
    name: '水岸翼楼近景', ref: 'R001', source: 'https://commons.wikimedia.org/wiki/File:内蒙古大学南校区主楼.jpg',
    position: [96, 1.65, 72.8], target: [-2.1, 14.2, 25], fov: 46.2, aspect: 670 / 502,
  },
  aerial: {
    name: '航拍 · 广场与东端屋面', ref: 'R010', source: '',
    position: [152.136, 86.501, 66.453], target: [6.851, 22.692, 2.259], fov: 42.290, aspect: 1272 / 715,
  },
  rear: {
    name: '背侧 · 门廊与两翼', ref: 'R011', source: '',
    position: [-85.006, 12.510, -116.466], target: [13.684, 14.847, -24.847], fov: 49.112, aspect: 1440 / 1078,
  },
  standard: {
    name: '正面 · 三冠与门廊', ref: 'R012', source: '',
    position: [2.344, 2.781, 137.076], target: [-4.986, 21.828, -10.615], fov: 40.062, aspect: 1280 / 1706,
  },
} as const satisfies Record<string, View>

export type ViewId = keyof typeof views
export function isView(id: string | null): id is ViewId {
  return id !== null && Object.hasOwn(views, id)
}
