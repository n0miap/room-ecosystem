# Hướng dẫn bật Cào Ảnh Pinout & Giá 4 Shop 24/7 Miễn Phí (Không Cần Bật Laptop)

Tệp `worker.js` trong thư mục này thay thế hoàn toàn `pinout_server.py` cho việc **tự động cào ảnh Pinout (Bing HD + Wikimedia)**, **so sánh giá 4 shop VN (Tuyết Nga, HShop, Caka, Shopee)**, và **AI Overview Cache**.

Chỉ cần làm **1 lần duy nhất** (~2 phút, miễn phí 100.000 request/ngày, không cần thẻ Visa):

## Bước 1: Tạo Cloudflare Worker trên trình duyệt
1. Mở [dash.cloudflare.com](https://dash.cloudflare.com) và đăng nhập (hoặc đăng ký tài khoản miễn phí).
2. Ở menu bên trái chọn **Workers & Pages** -> bấm **Create** (hoặc **Create application**) -> chọn **Create Worker** -> chọn **Deploy** ngay mẫu mặc định.
3. Sau khi tạo xong, bấm nút **Edit code** ở góc phải trên.
4. Xóa hết code mẫu trong trình soạn thảo, copy toàn bộ nội dung file [`worker.js`](worker.js) dán vào rồi bấm **Deploy** (góc phải trên).

## Bước 2: Lấy link Worker `https://...workers.dev`
Sau khi Deploy thành công, bạn sẽ có 1 link cố định dạng:
`https://ee-lab-scraper.ten-cua-ban.workers.dev`

## Bước 3: Dán link vào Web (tự đồng bộ cho cả Laptop & Điện thoại)
1. Mở Web / App trên điện thoại hoặc Laptop -> bấm **Cài đặt** -> chọn tab **2. Server & ĐT**.
2. Dán link `https://...workers.dev` vào ô **Địa Chỉ Server Cào Ảnh** rồi bấm **Lưu Địa Chỉ**.
3. Trang web sẽ tự lưu link này lên Firebase (`/ee_lab_v2/workerUrl.json`) — từ nay dù **tắt hẳn Laptop**, cả điện thoại ngoài 4G lẫn `http://192.168.100.205` đều cào ảnh Pinout & giá 4 shop bình thường 24/7!
