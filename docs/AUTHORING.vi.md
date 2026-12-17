# Soạn, kiểm thử và xuất bản bài toán Polygon

[README tiếng Việt](README.vi.md) · [English authoring guide](AUTHORING.md)

Hướng dẫn này áp dụng cho mã nguồn hiện tại. Các gói npm và bản `.exe` đã phát hành chưa có những thay đổi này. Sau khi [build từ mã nguồn](README.vi.md#development), có thể chạy các lệnh bên dưới bằng `npm run cli --` thay cho `pyp`, từ thư mục gốc của kho mã nguồn.

## Dùng ứng dụng Desktop

1. Mở **Cài đặt**, thêm hồ sơ API Polygon và kiểm tra kết nối. Giữ bí mật API Secret.
2. Mở **Thư mục bài tập cục bộ**, chọn thư mục trống, rồi nhập tên bài, ngôn ngữ đề, giới hạn thời gian và bộ nhớ.
3. Chọn **Bộ kiểm tra có sẵn**. Giữ **Kèm thư viện** để có `testlib.h`, giấy phép và mã checker chuẩn dùng offline.
4. Khởi tạo thư mục bài. Thay đề, lời giải mẫu, validator, trình sinh và bộ test A+B bằng nội dung bài của bạn. Kiểm thử trước khi tải lên.
5. Nếu chưa liên kết ID và muốn tạo bài thật trên Polygon, chọn **Tạo bài toán từ xa** rồi xác nhận. Nếu đã liên kết ID, chọn **Xuất bản lên Polygon**. Để đẩy lên một bài có sẵn khác, dùng biểu mẫu đẩy bài và nhập đúng ID.
6. Xem kết quả từng bước. Mở bài trên Polygon để kiểm tra lại trước khi commit bản sao làm việc hoặc đóng gói.

## Dùng CLI

Liệt kê các checker rồi khởi tạo bài cục bộ. `init` không gọi Polygon và mặc định kèm thư viện; chỉ thêm `--no-libraries` nếu bạn muốn tự cung cấp các tệp này.

```sh
pyp init --list-checkers
pyp init ./my-problem --name my-problem --langs vi,en,zh --checker tokens --time-limit 1000 --memory-limit 256
```

Sửa và kiểm thử nội dung, rồi thiết lập hồ sơ API. Khi bỏ `--secret`, CLI hỏi secret mà không hiện nội dung bạn nhập. `--active` chọn hồ sơ vừa thêm để dùng ngay.

```sh
pyp auth add default --key YOUR_API_KEY --active
pyp auth test
```

Chỉ chạy lệnh sau khi muốn tạo bài thật trên Polygon. Nếu thư mục chưa có ID, `--create` tạo bài mới rồi tải nội dung lên bản sao làm việc; mặc định không commit.

```sh
pyp publish ./my-problem --create
```

ID mới được lưu vào `problem.json` (hoặc `problem.yaml`) trước khi tải nội dung lên. Nếu tải lên không đầy đủ, xem bước lỗi, sửa nguyên nhân rồi chạy lại bằng ID đã lưu. Không xoá ID để thử lại.

```sh
pyp publish ./my-problem
```

Để liên kết và xuất bản vào bài có sẵn, chỉ định ID thay cho `--create`. Lệnh `push` theo ID vẫn dùng được; chỉ thêm `--commit` khi nội dung đã được rà soát và bạn muốn commit trên Polygon.

```sh
pyp publish ./my-problem --problem-id 123456
pyp push 123456 ./my-problem
pyp push 123456 ./my-problem --commit --message "Đã kiểm tra nội dung"
```

Nếu Polygon đã tạo bài nhưng không lưu được ID cục bộ, giữ ID trong thông báo lỗi và dùng `pyp push` với ID đó. Nếu chưa biết bài đã được tạo hay chưa, kiểm tra danh sách bài trên Polygon trước khi xử lý `.pyp-publish.lock` hoặc thử tạo lại. Không xoá khoá khi còn tiến trình xuất bản đang chạy.

Không ghi API Secret thật vào script, lịch sử lệnh, ảnh chụp hay kho Git. Hồ sơ API lưu cục bộ, không phải kho thông tin xác thực được mã hoá.

## Chọn checker

| Tuỳ chọn | Dạng đáp án |
| --- | --- |
| `tokens` | So sánh các token theo thứ tự, bỏ qua khoảng trắng phân cách. Đây là mặc định. |
| `exact` | So sánh theo dòng, giữ khoảng trắng có ý nghĩa; không so từng byte. |
| `integers` | Dãy số nguyên có dấu 64 bit theo thứ tự. |
| `integer` | Một số nguyên có dấu 32 bit. |
| `float-4`, `float-6`, `float-9` | Dãy số thực với sai số tuyệt đối hoặc tương đối tương ứng `1e-4`, `1e-6`, `1e-9`. |
| `yes-no` | Một token YES hoặc NO, không phân biệt hoa thường. Sửa đề, lời giải và mẫu A+B trước khi dùng. |
| `custom` | Sửa `files/source/checker.cpp` cho định dạng đáp án riêng. |

Đọc mã nguồn của checker đã chọn để hiểu cách xử lý trường hợp biên. Với checker tự viết, kiểm tra cả đầu ra hợp lệ lẫn sai định dạng, và bảo đảm checker đọc đúng đáp án chuẩn.

## Kiểm thử offline với testlib

PYP kèm `testlib.h`, `LICENSE.testlib`, `TESTLIB-PROVENANCE.json` và mã checker chuẩn trong `checkers/`, cố định theo một phiên bản nguồn. Giữ lại giấy phép và thông tin nguồn gốc. Các tệp này phục vụ phát triển cục bộ; Polygon đã có `testlib.h` và checker `std::`, nên không tải thêm bản sao lên. Khai báo validator, trình sinh, lời giải và checker hoặc interactor tự viết trong manifest nếu bài cần chúng.

PYP không kèm trình biên dịch C++. Sau khi cài trình biên dịch, làm theo `README.local.md` được sinh trong thư mục bài. Chạy từ thư mục gốc của bài, dùng `-I .` khi biên dịch các tệp phụ trợ để tìm `testlib.h`. Biên dịch trình sinh, validator, lời giải chính và checker; sinh một đầu vào với seed cố định, chạy validator và lời giải chính, rồi gọi checker theo thứ tự: tệp input, đầu ra thí sinh, đáp án chuẩn.

Trước khi xuất bản, hãy kiểm tra:

- Đề, ràng buộc trong validator, lời giải chính và ví dụ nhất quán; mỗi ví dụ có cả input và đáp án đúng.
- Cùng một seed cho cùng một test; đầu vào sinh ra qua được validator.
- Lời giải đúng được chấp nhận, lời giải sai có chủ đích bị loại. Đối chiếu với đáp án độc lập thay vì chỉ so lời giải chính với chính nó.
- Sai số số thực, giao thức tương tác và cách tính điểm đúng như đề mô tả, nếu có.

## Chia sẻ bài trên Polygon

Mở một bài trên Polygon, rồi vào **Thông tin chung** → **Chia sẻ bài toán** trong PYP. Nhập tên người dùng Polygon đã tồn tại và chọn **READ** (chỉ đọc) hoặc **READ / WRITE** (đọc và ghi, giá trị API là `WRITE`).

Quyền thay đổi ngay trên Polygon, không cần commit bản sao làm việc. Chỉ cấp `WRITE` cho người bạn tin cậy: họ có thể sửa bài và có thể thay đổi quyền trực tiếp của người khác. Ứng dụng yêu cầu xác nhận khi thu hồi quyền; thu hồi mục trực tiếp không xoá quyền thừa hưởng từ nhóm.

Không thể cấp `OWNER`, đổi chủ sở hữu hoặc sửa mục `@group` qua giao diện này. Quyền `WRITE` thừa hưởng có thể đủ để xem danh sách, nhưng muốn đổi quyền phải có `WRITE` hoặc `OWNER` trực tiếp.

## Cho AI chỉnh sửa đề bài qua MCP

Cấu hình AI agent chạy `pyp mcp serve --workspace C:/problems/my-problem` bằng kết nối stdio. Dùng đường dẫn tuyệt đối đến workspace đã khởi tạo. Xem cấu hình mẫu trong [README](../README.md#ai-agents-mcp).

MCP chỉ chỉnh các mục nội dung đề cục bộ trong workspace đã chọn, không gọi Polygon. Xem nội dung trước và sau trong lịch sử chỉnh sửa của workspace. Tải lại workspace và duyệt thay đổi trước khi xuất bản.
