import type { DecisionProfile } from "../merchants/decision-access.ts";

const retail = ["Cafe", "Trà sữa", "Nhà hàng", "Quán ăn"];
export type Playbook = {
  slug: string;
  categories: string[];
  model?: DecisionProfile["businessModel"];
  size?: "single-site" | "small-network" | "multi-site";
  barrier: string;
  channel: string;
  angle: string;
  opening: string;
  closing: string;
};
export const pilotPlaybooks: Playbook[] = [
  {slug:"food-small-network",categories:retail,size:"small-network",barrier:"Cần kiểm tra mỗi điểm bán có chương trình và quy trình duyệt riêng hay không.",channel:"Hỏi đầu mối phụ trách thử nghiệm cho nhóm cửa hàng.",angle:"Chọn một điểm bán cùng người có thẩm quyền để khảo sát phương án, trước khi đề xuất mở rộng.",opening:"Anh/chị cho em xin đầu mối phụ trách chương trình thử nghiệm ở các điểm bán được không ạ?",closing:"Xin một lịch để thống nhất điểm bán thử, người duyệt và cách đánh giá."},
  {
    slug: "chain",
    categories: [],
    model: "chain",
    barrier: "Có thể cần đầu mối phê duyệt tại trụ sở.",
    channel: "Hỏi quy trình chuyển đề xuất cho người phụ trách hợp tác.",
    angle:
      "Chuẩn bị một đề xuất thử nghiệm tại một điểm bán sau khi xác nhận phạm vi được duyệt.",
    opening:
      "Anh/chị cho em hỏi ai phụ trách xem xét đối tác cho các điểm bán?",
    closing:
      "Xin đầu mối và lịch trao đổi. Xác nhận thẩm quyền trước khi đề xuất thử nghiệm.",
  },
  {
    slug: "franchise",
    categories: [],
    model: "franchise",
    barrier: "Quyền quyết định có thể phụ thuộc vào bên nhượng quyền.",
    channel: "Xác minh chủ điểm bán được quyền đề xuất hay phải xin duyệt.",
    angle: "Tìm một phạm vi thử nghiệm phù hợp với quy định thương hiệu.",
    opening:
      "Anh/chị cho em hỏi chương trình tại cửa hàng do điểm bán hay bên nhượng quyền duyệt ạ?",
    closing:
      "Thống nhất đầu mối và bước xin duyệt. Chỉ bàn điều khoản đã xác nhận.",
  },
  {
    slug: "food",
    categories: retail,
    barrier:
      "Cần xác minh mục tiêu, khung giờ và xung đột với chương trình hiện tại.",
    channel:
      "Hỏi thời điểm quản lý thuận tiện. Nếu có số hợp lệ, gọi ngắn để xin lịch.",
    angle:
      "Trao đổi khả năng thử voucher hoặc combo trong khung giờ do cửa hàng chọn.",
    opening:
      "Em muốn xin phép hỏi người phụ trách chương trình tại quán. Anh/chị có thể chỉ giúp em đầu mối được không?",
    closing:
      "Hỏi điều kiện cửa hàng muốn thử. Xin lịch trao đổi và thống nhất một bước kiểm chứng trước khi bàn điều khoản.",
  },
  {
    slug: "service",
    categories: ["Spa", "Barber", "Giải trí", "Karaoke"],
    barrier:
      "Cần xem công suất, giới hạn đặt lịch và cách xử lý thay đổi lịch.",
    channel: "Xin lịch gặp người duyệt chương trình vào khung giờ ít khách.",
    angle:
      "Khảo sát một dịch vụ có thể thử với số lượt và lịch do cửa hàng kiểm soát.",
    opening:
      "Anh/chị cho em xin một khung giờ ngắn để trao đổi về nhu cầu lấp lịch dịch vụ được không ạ?",
    closing:
      "Xác nhận dịch vụ, điều kiện đặt lịch và người duyệt. Hẹn trao đổi phương án thử.",
  },
  {
    slug: "general",
    categories: [],
    barrier: "Chưa rõ nhu cầu và thẩm quyền.",
    channel: "Dùng kênh cửa hàng có sẵn để xin gặp người có thẩm quyền.",
    angle: "Tìm hiểu mục tiêu thực tế trước khi trình bày một phương án.",
    opening:
      "Em có thể trao đổi với người phụ trách hợp tác của cửa hàng vào lúc nào ạ?",
    closing: "Tóm tắt nhu cầu đã xác nhận và xin một lịch trao đổi cụ thể.",
  },
];

export function playbookSize(knownLocations?:number):Playbook["size"] {
  return !knownLocations ? undefined : knownLocations === 1 ? "single-site" : knownLocations <= 5 ? "small-network" : "multi-site";
}
export function selectPlaybook(templates:Playbook[], category:string, profile:Pick<DecisionProfile,"businessModel"|"verifiedLocations">) {
  const size=playbookSize(profile.verifiedLocations);
  return templates.filter(template=>(!template.size||template.size===size) && (!template.model||template.model===profile.businessModel) && (!template.categories.length||template.categories.includes(category)))
  .sort((a,b)=>Number(!!b.model)*4+Number(!!b.size)*2+Number(!!b.categories.length)-Number(!!a.model)*4-Number(!!a.size)*2-Number(!!a.categories.length))[0];
}
