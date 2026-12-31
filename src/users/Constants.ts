 
export const enum Common {
    AdminUserId             = 1000001,

    NicknameMinLength       = 4,
    NicknameMaxLength       = 20,
    AccountMaxLength        = 20,
    RawPasswordMaxLength    = 20,

    MinDummyUserId          = 100,
    DummyUsersCount         = 100,
}

 
export const enum LogoutTypeId {
    SelfRequest      = 0,
    LoginCollision   = 1,
    NetworkFailure   = 2,
    AccountBanned    = 3,
    PasswordChanged  = 4,
    AccountCompleted = 5,
    SessionRevoked   = 6,
}
