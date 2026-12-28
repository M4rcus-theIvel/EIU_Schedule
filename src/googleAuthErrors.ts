export class GoogleNotConfiguredError extends Error {
  constructor() {
    super('Chưa cấu hình Google Client ID cho ứng dụng.');
    this.name = 'GoogleNotConfiguredError';
  }
}

export class GoogleCancelledError extends Error {
  constructor() {
    super('Đã hủy đăng nhập Google.');
    this.name = 'GoogleCancelledError';
  }
}

export class GoogleAudienceRejectedError extends Error {
  constructor(detail?: string) {
    super(
      detail ||
        'Cổng EIU từ chối token Google từ ứng dụng bên thứ ba. Bạn hãy đặt mật khẩu AAO qua email @eiu.edu.vn để đăng nhập ổn định.',
    );
    this.name = 'GoogleAudienceRejectedError';
  }
}
