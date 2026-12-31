import {
    Utils_ClientErrorCode,
    Utils_ServerErrorCode,
} from "../internal.ts";

export type ErrorTextEntry = readonly [zh: string, en: string, es: string];

export const ErrorText: Readonly<Record<number, ErrorTextEntry>> = {
    [Utils_ServerErrorCode.ServerErrorCode.NoError] : [
        "",
        "",
        "",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.IllegalRequest0000] : [
        "非法请求",
        "Illegal request.",
        "Solicitud ilegal.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.BwWarRuleHelper_GetErrorCodeForRuleForPlayers_0031] : [
        `合作模式中，真人玩家数量不能小于2`,
        `In co-op mode, the number of human players cannot be less than 2.`,
        `En el modo cooperativo, el número de jugadores humanos no puede ser menor que 2.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000] : [
        `请求过于频繁，请稍后重试`,
        `Too many requests, please retry later.`,
        `Demasiadas solicitudes. Por favor, inténtelo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001] : [
        `请求过于频繁，请稍后重试`,
        `Too many requests, please retry later.`,
        `Demasiadas solicitudes. Por favor, inténtelo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeCcrJoinRoom_DoExecute_0000] : [
        `房间不存在`,
        `The room doesn't exist.`,
        `La sala no existe.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserLogin0001] : [
        "账号不合法，请检查后重试",
        "Invalid account.",
        "Cuenta no válida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserLogin0002] : [
        "您已处于登陆状态，不可再次登陆",
        "You have logged in already.",
        "Ya has iniciado sesión.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserLogin0003] : [
        "密码不合法，请检查后重试",
        "Invalid password.",
        "Contraseña no válida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserLogin_DoExecute_0005] : [
        "账号或密码不正确，请检查后重试",
        "Incorrect account and/or password.",
        "Cuenta o contraseña incorrectas.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLogin_0000] : [
        "账号或密码不正确，请检查后重试",
        "Incorrect account and/or password.",
        "Cuenta o contraseña incorrectas.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLogin_0001] : [
        "此账号已被禁止登陆",
        "The account is forbidden.",
        "Esta cuenta está prohibida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0000] : [
        "登录会话凭证格式无效，请重新登录",
        "Invalid session token format. Please log in again.",
        "Formato de token de sesión no válido. Por favor, inicia sesión de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0001] : [
        "您已处于登录状态，不可再次登录",
        "You have logged in already.",
        "Ya has iniciado sesión.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0002] : [
        "登录会话已过期或已失效，请重新登录",
        "Session has expired or been revoked. Please log in again.",
        "La sesión ha caducado o ha sido revocada. Por favor, inicia sesión de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLoginBySessionToken_0000] : [
        "此账号已被禁止登录",
        "The account is forbidden.",
        "Esta cuenta está prohibida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0000] : [
        "您已处于登陆状态，不可再次登陆",
        "You have logged in already.",
        "Ya has iniciado sesión.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0001] : [
        "本地快速登录凭证无效，请重试或注册账号",
        "Invalid local quick-login token. Please retry or register.",
        "Token de inicio rápido local no válido. Por favor, inténtalo de nuevo o regístrate.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0002] : [
        "本地快速登录凭证无效，请重新登录",
        "Invalid local quick-login token. Please log in again.",
        "Token de inicio rápido local no válido. Por favor, inicia sesión de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0003] : [
        "快速登录账号不存在或已绑定正式账号，请使用账号密码登录",
        "Quick-login account not found or already bound. Please log in with your account and password.",
        "Cuenta de inicio rápido no encontrada o ya vinculada. Por favor, inicia sesión con tu cuenta y contraseña.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0004] : [
        "请不要频繁创建账号",
        "Please do not create accounts too often.",
        "Por favor, no crees cuentas con demasiada frecuencia.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0005] : [
        "快速登录失败，请重试",
        "Quick login failed. Please retry.",
        "El inicio rápido ha fallado. Por favor, inténtalo de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0000] : [
        "本地快速登录凭证已失效，请重新登录",
        "Local quick-login token is invalid. Please try again.",
        "El token de inicio rápido local no es válido. Por favor, inténtalo de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0001] : [
        "此账号已被禁止登陆",
        "The account is forbidden.",
        "Esta cuenta está prohibida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0002] : [
        "该账号已绑定正式登录信息，请使用账号密码登录",
        "This account is already bound. Please log in with your account and password.",
        "Esta cuenta ya está vinculada. Por favor, inicia sesión con tu cuenta y contraseña.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0000] : [
        "账号不符合要求，请检查后重试",
        "Invalid account.",
        "Cuenta no válida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0001] : [
        "该账号已被注册，请修改后再试",
        "The account has been registered.",
        "Esta cuenta ya está registrada.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0002] : [
        "密码不符合要求，请检查后重试",
        "Invalid password.",
        "Contraseña no válida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0003] : [
        "昵称不符合要求，请检查后重试",
        "Invalid nickname.",
        "Apodo no válido.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0004] : [
        "该昵称已被使用，请修改后再试",
        "The nickname has been used.",
        "Este apodo ya está en uso.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0005] : [
        "您已经补充过登录信息",
        "Your login info has already been set.",
        "Tu información de inicio de sesión ya ha sido configurada.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0006] : [
        "该账号已被注册，请修改后再试",
        "The account has been registered.",
        "Esta cuenta ya está registrada.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserCompleteAccount_0007] : [
        "该昵称已被使用，请修改后再试",
        "The nickname has been used.",
        "Este apodo ya está en uso.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserCompleteAccount_0000] : [
        "您已经补充过登录信息",
        "Your login info has already been set.",
        "Tu información de inicio de sesión ya ha sido configurada.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserCompleteAccount_0001] : [
        "补充登录信息失败，请重试",
        "Failed to save login info. Please retry.",
        "Error al guardar la información de inicio de sesión. Por favor, inténtalo de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserSetPassword0003] : [
        "请先补充登录信息",
        "Please set your login info first.",
        "Por favor, configura primero tu información de inicio de sesión.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserRequestEmailVerificationCode_0000] : [
        `您的请求过于频繁，请稍后重试。`,
        `Your query requests are too frequent. Please retry later.`,
        `Tus solicitudes son demasiado frecuentes. Por favor, inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserRequestEmailVerificationCode_0001] : [
        `邮件发送失败，请检查地址并稍后重试。`,
        `Email delivery failed, please check the address and try again later.`,
        `Error al enviar el correo electrónico. Por favor, comprueba la dirección e inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserVerifyEmail_0003] : [
        `该邮箱已被其他玩家使用，请更换。`,
        `This email is already used by another player. Please change your email.`,
        `Este correo electrónico ya está siendo usado por otro jugador. Por favor, cambia tu correo electrónico.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserRequestPasswordVerificationCode_0000] : [
        `该账户尚未绑定邮箱。`,
        `The account is not yet tied to an email address.`,
        `La cuenta aún no está vinculada a un correo electrónico.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserRequestPasswordVerificationCode_0001] : [
        `您的请求过于频繁，请稍后重试。`,
        `Your query requests are too frequent. Please retry later.`,
        `Tus solicitudes son demasiado frecuentes. Por favor, inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserRequestPasswordVerificationCode_0002] : [
        `邮件发送失败，请稍后重试。`,
        `Email delivery failed, please try again later.`,
        `Error al enviar el correo electrónico. Por favor, inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainCampaign_ExeCmSetCampaignMapEnabled_0003] : [
        `地图数据非法，无法发布`,
        `The map is invalid and can not be published.`,
        `El mapa no es válido y no se puede publicar.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeCmSetCampaignMapRawData_Execute_0003] : [
        `地图数据不合法`,
        `The map is invalid.`,
        `El mapa no es válido.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0000] : [
        "账号不符合要求，请检查后重试",
        "Invalid account.",
        "Cuenta no válida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0001] : [
        "账号不能以“guest_”开头，请修改后再试",
        "The account cannot start with \"guest_\".",
        "La cuenta no puede comenzar con \"guest_\".",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0002] : [
        "密码不符合要求，请检查后重试",
        "Invalid password.",
        "Contraseña no válida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0003] : [
        "昵称不符合要求，请检查后重试",
        "Invalid nickname.",
        "Apodo no válido.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0004] : [
        "昵称不能以“guest_”开头，请修改后再试",
        "The nickname cannot start with \"guest_\".",
        "El apodo no puede comenzar con \"guest_\".",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0005] : [
        "您已处于登陆状态，不可注册账号",
        "You have logged in already.",
        "Ya has iniciado sesión.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0006] : [
        "该账号已被注册，请修改后再试",
        "The account has been registered.",
        "Esta cuenta ya está registrada.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0007] : [
        "该昵称已被使用，请修改后再试",
        "The nickname has been used.",
        "Este apodo ya está en uso.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0008] : [
        "请不要频繁注册账号",
        "Please do not register your account too often.",
        "Por favor, no registres tu cuenta con demasiada frecuencia.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRegister_ExeWithSocket_0009] : [
        "注册失败，请重试",
        "Failed to register. Please retry.",
        "Error al registrarse. Por favor, inténtalo de nuevo.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeUserRequestEmailVerificationCode_ExeWithSocket_0001] : [
        `该邮箱已被其他玩家使用，请更换。`,
        `This email is already used by another player. Please change your email.`,
        `Este correo electrónico ya está siendo usado por otro jugador. Por favor, cambia tu correo electrónico.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserSetNickname0000] : [
        "昵称不符合要求，请检查后重试",
        "Invalid nickname.",
        "Apodo no válido.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserSetNickname0001] : [
        "该昵称已被使用，请修改后再试",
        "The nickname has been used.",
        "Este apodo ya está en uso.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrCreateRoom_DoExecute_0007] : [
        "您已加入了许多未开战的房间，请退出部分后重试",
        "You have joined too many rooms.",
        "Te has unido a demasiadas salas.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrCreateRoom_DoExecute_0008] : [
        "您已创建了许多未开始的房间，请退出部分后重试",
        "You have created too many rooms simultaneously.",
        "Has creado demasiadas salas simultáneamente.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrExitRoom_DoExecute_0001] : [
        "房间不存在",
        "The room doesn't exist.",
        "La sala no existe.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrExitRoom_DoExecute_0003] : [
        "您并未参加该战局",
        "You haven't joined the game.",
        "No te has unido a esta partida.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrJoinRoom_DoExecute_0003] : [
        "您已参与了许多未开始的战局，请退出部分后重试",
        "You have joined too many wars.",
        "Te has unido a demasiadas partidas.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrJoinRoom_DoExecute_0005] : [
        "房间不存在",
        "The room doesn't exist.",
        "La sala no existe.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrJoinRoom_DoExecute_0011] : [
        "您已加入了该房间。",
        "You have already joined the room.",
        "Ya te has unido a esta sala.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoom_McrStartJoinRoom_0003] : [
        `房间已满员。`,
        `The room is full.`,
        `La sala está llena.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrStartWar_DoExecute_0006] : [
        `房间未满员`,
        `There not enough players in the room.`,
        `No hay suficientes jugadores en la sala.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMcrStartWar_DoExecute_0007] : [
        `还有玩家未准备就绪`,
        `Some players are not ready yet.`,
        `Algunos jugadores aún no están listos.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorChatMessageManager_AddToPrivate_0002] : [
        `您已被对方屏蔽，无法发送消息`,
        `You are blocked by the player.`,
        `El jugador te ha bloqueado.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorChatMessageManager_AddToPrivate_0003] : [
        `新账号需等待一段时间后才能在私聊频道发送消息，如有不便敬请谅解。`,
        `New accounts will have to wait for a while before messages can be sent in the private channel.`,
        `Las cuentas nuevas deben esperar un tiempo antes de poder enviar mensajes en el canal privado.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorChatMessageManager_AddToPrivate_0004] : [
        `您尚未完成电子邮件验证。`,
        `You have not completed email verification.`,
        `Aún no has completado la verificación de correo electrónico.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorChatMessageManager_AddToPrivate_0005] : [
        `对方拒绝接受未关注玩家的私聊信息。`,
        `The player doesn't accept PMs from not following players.`,
        `El jugador no acepta mensajes privados de jugadores a los que no sigue.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorChatMessageManager_AddToPublicChannel_0002] : [
        `新账号需等待一段时间后才能在公共频道发送消息，如有不便敬请谅解。`,
        `New accounts will have to wait for a while before messages can be sent in the public channel.`,
        `Las cuentas nuevas deben esperar un tiempo antes de poder enviar mensajes en el canal público.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorChatMessageManager_AddToPublicChannel_0003] : [
        `您尚未完成电子邮件验证。`,
        `You have not completed email verification.`,
        `Aún no has completado la verificación de correo electrónico.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeChatAddMessage_ExeWithSocket_0006] : [
        `您说话太频繁了，请稍后再试`,
        `Please wait a moment before sending another message.`,
        `Por favor, espera un momento antes de enviar otro mensaje.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgMapGetRawData0001] : [
        "地图不存在，获取raw data失败。",
        "The map doesn't exist thus fail to get its raw data.",
        "El mapa no existe, por lo que no se pueden obtener sus datos sin procesar.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgUserGetPublicInfo0001] : [
        "用户不存在，获取user public info失败。",
        "The user doesn't exist thus fail to get its public info.",
        "El usuario no existe, por lo que no se puede obtener su información pública.",
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwCommonContinueWar_ExeWithSocket_0001] : [
        `战局不存在`,
        `The game doesn't exist.`,
        `La partida no existe.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwCommonContinueWar_ExeWithSocket_0002] : [
        `您未参与该战局`,
        `You have not joined the game.`,
        `No te has unido a esta partida.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeCcrCreateRoom_DoExecute_0019] : [
        `AI玩家的颜色设置不合法`,
        `The colors of the A.I. players are invalid.`,
        `Los colores de los jugadores de IA no son válidos.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeCcrCreateRoom_DoExecute_0020] : [
        `AI玩家的颜色与您自己的势力颜色冲突`,
        `The colors of you and the A.I. players are invalid.`,
        `Tu color y los colores de los jugadores de IA entran en conflicto.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwActionPlayerEndTurn_DoExecute_0001] : [
        `战局不存在`,
        `The game doesn't exist.`,
        `La partida no existe.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwActionPlayerEndTurn_DoExecute_0002] : [
        `战局数据不同步，请刷新`,
        `The local data is out of synchronization. Please refresh.`,
        `Los datos locales están desincronizados. Por favor, actualiza la página.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwActionPlayerEndTurn_DoExecute_0005] : [
        `当前无法结束您的回合`,
        `Unable to end turn.`,
        `No se puede terminar el turno.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwActionPlayerEndTurn_DoExecute_0008] : [
        `您尚未完成关于和局的投票`,
        `You haven't voted for the draw of game.`,
        `Aún no has votado por el empate de la partida.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgMpwWatchMakeRequest_ExeWithSocket_0004] : [
        `已请求观战该玩家`,
        `You have already requested to watch the player.`,
        `Ya has solicitado ver a este jugador.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgMpwWatchMakeRequest_ExeWithSocket_0005] : [
        `观战请求已被接受`,
        `The request has already been accepted.`,
        `La solicitud ya ha sido aceptada.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgMpwWatchHandleRequest_ExeWithSocket_0006] : [
        `该观战请求不存在或已经失效`,
        `The request doesn't exist or has expired.`,
        `La solicitud no existe o ha caducado.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMfrCreateRoom_DoExecute_0016] : [
        `真人玩家的颜色不能与A.I.的相同。`,
        `The color of human players can not be the same as that of A.I..`,
        `El color de los jugadores humanos no puede ser igual al de la IA.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMfrCreateRoom_DoExecute_0019] : [
        `至少需要2名真人玩家。`,
        `There must be at least 2 human players.`,
        `Debe haber al menos 2 jugadores humanos.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMfrStartWar_DoExecute_0005] : [
        `玩家数量不足，请等待更多玩家进入房间。`,
        `There not enough players in the room. Please wait until more players join.`,
        `No hay suficientes jugadores en la sala. Por favor, espera hasta que se unan más jugadores.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwGetHalfwayReplayData_ExeWithSocket_0001] : [
        `战局已结束，无法即时回放`,
        `Failed to replay this war because the war is over.`,
        `No se pudo reproducir esta partida porque ya ha terminado.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwGetHalfwayReplayData_ExeWithSocket_0002] : [
        `您无权观看此战局的即时回放，请先申请观战`,
        `You don't have the permission to view the in-game replay of this war.`,
        `No tienes permiso para ver la repetición en directo de esta partida.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeMpwGetHalfwayReplayData_ExeWithSocket_0003] : [
        `此战局未有回放步骤数据（或数据已丢失），无法即时回放`,
        `Failed to replay this war because there is no data or some of the data has been lost.`,
        `No se pudo reproducir esta partida porque no hay datos o se han perdido algunos datos.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeSpmCreateSrw_ExeWithSocket_0020] : [
        `各个玩家使用的势力颜色必须互不相同`,
        `Players can't use the same color.`,
        `Los jugadores no pueden usar el mismo color.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeSpmGetReplayData_ExeWithSocket_0001] : [
        `回放数据不存在，请尝试刷新游戏。`,
        `The replay data doesn't exist. Try refresh the game.`,
        `Los datos de la repetición no existen. Intenta actualizar el juego.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgSpmSaveScw0005] : [
        `存档文件太大，无法保存`,
        `The save file is too big to be saved.`,
        `El archivo de guardado es demasiado grande para guardarse.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgSpmSaveSfw0005] : [
        `存档文件太大，无法保存`,
        `The save file is too big to be saved.`,
        `El archivo de guardado es demasiado grande para guardarse.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.MsgSpmSaveSrw0008] : [
        `存档文件太大，无法保存`,
        `The save file is too big to be saved.`,
        `El archivo de guardado es demasiado grande para guardarse.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoom_McrStartCreateWar_0005] : [
        `玩家数量不足，请等待更多玩家进入房间。`,
        `There not enough players in the room. Please wait until more players join.`,
        `No hay suficientes jugadores en la sala. Por favor, espera hasta que se unan más jugadores.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoom_McrStartCreateWar_0006] : [
        `尚有玩家未准备就绪`,
        `Some players are not ready.`,
        `Algunos jugadores aún no están listos.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoom_McrStartExitRoom_0004] : [
        `您是房间里的最后一位玩家，不能直接退出房间`,
        `You are the last player in the room. You can't exit the room directly.`,
        `Eres el último jugador en la sala. No puedes salir de la sala directamente.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoom_McrStartJoinRoom_0002] : [
        `房主已禁止您再次进入该房间`,
        `You are disallowed to re-entry the room by the room owner.`,
        `El anfitrión de la sala te ha prohibido volver a entrar en ella.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoom_McrStartJoinRoom_0006] : [
        `房主已禁止您进入该房间`,
        `You are disallowed to enter the room by the room owner.`,
        `El anfitrión de la sala te ha prohibido entrar en ella.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoomCreator_McrStartCheckAndCreateRoom_0000] : [
        `您已加入了许多未开战的房间，请退出部分房间后重试`,
        `You have joined too many rooms, please exit some of them.`,
        `Te has unido a demasiadas salas. Por favor, sal de algunas de ellas.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoomManager_McrStartSendJoinedRoomIdArray_0000] : [
        `您的请求过于频繁，请稍后重试`,
        `Your query requests are too frequent. Please retry later.`,
        `Tus solicitudes son demasiado frecuentes. Por favor, inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMcrRoomManager_McrStartSendJoinableRoomIdArray_0000] : [
        `您的请求过于频繁，请稍后重试`,
        `Your query requests are too frequent. Please retry later.`,
        `Tus solicitudes son demasiado frecuentes. Por favor, inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorCcrRoom_CcrStartJoinRoom_0002] : [
        `房主已禁止您再次进入该房间`,
        `You are disallowed to re-entry the room by the room owner.`,
        `El anfitrión de la sala te ha prohibido volver a entrar en ella.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorCcrRoom_CcrStartJoinRoom_0006] : [
        `房主已禁止您进入该房间`,
        `You are disallowed to enter the room by the room owner.`,
        `El anfitrión de la sala te ha prohibido entrar en ella.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorCcrRoomCreator_CcrStartCheckAndCreateRoom_0000] : [
        `您已加入了许多未开战的房间，请退出部分房间后重试`,
        `You have joined too many rooms, please exit some of them.`,
        `Te has unido a demasiadas salas. Por favor, sal de algunas de ellas.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMfrRoom_MfrStartCreateWar_0005] : [
        `势力颜色不合法`,
        `The colors of the forces are invalid.`,
        `Los colores de las fuerzas no son válidos.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMfrRoom_MfrStartJoinRoom_0002] : [
        `房主已禁止您再次进入该房间`,
        `You are disallowed to re-entry the room by the room owner.`,
        `El anfitrión de la sala te ha prohibido volver a entrar en ella.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMfrRoom_MfrStartJoinRoom_0005] : [
        `房主已禁止您进入该房间`,
        `You are disallowed to enter the room by the room owner.`,
        `El anfitrión de la sala te ha prohibido entrar en ella.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorMfrRoomCreator_MfrStartCheckAndCreateRoom_0000] : [
        `您已加入了许多未开战的房间，请退出部分房间后重试`,
        `You have joined too many rooms, please exit some of them.`,
        `Te has unido a demasiadas salas. Por favor, sal de algunas de ellas.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ActorReplayManager_ReplayManagerSendFilteredReplayIdArray_0000] : [
        `您的请求过于频繁，请稍后重试`,
        `Your query requests are too frequent. Please retry later.`,
        `Tus solicitudes son demasiado frecuentes. Por favor, inténtalo de nuevo más tarde.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0000] : [
        `游客无法进行此操作，请注册账号。`,
        `Unavailable to guests. Please register. :)`,
        `No disponible para invitados. Por favor, regístrate. :)`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ExeAtRegister_Execute_0001] : [
        `您需要至少完成过一局排位赛。`,
        `You can't do this because you have completed no ranked matches in history.`,
        `No puedes hacer esto porque no has completado ninguna partida clasificatoria.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.ServerDisconnect0001] : [
        `服务器维护中`,
        `The server is under maintenance.`,
        `El servidor está en mantenimiento.`,
    ],

    [Utils_ClientErrorCode.ClientErrorCode.BwPlayerManager_Init_03] : [
        `势力颜色不合法`,
        `The colors of the forces are invalid.`,
        `Los colores de las fuerzas no son válidos.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhTaskObjective_GetErrorCode_01] : [
        `作战目标描述不合法。`,
        `The description of Task Objective is invalid.`,
        `La descripción del objetivo de misión no es válida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarEventHelper_GetErrorCodeForWarEventFullData_12] : [
        `存在未被引用的事件动作`,
        `There is a redundant event action. Please delete it via the 'Delete Redundancy' button if you don't need it.`,
        `Hay una acción de evento sin usar. Elimínala con el botón 'Eliminar redundancia' si no la necesitas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarEventHelper_GetErrorCodeForWarEventFullData_13] : [
        `存在未被引用的事件条件`,
        `There is a redundant event condition. Please delete it via the 'Delete Redundancy' button if you don't need it.`,
        `Hay una condición de evento sin usar. Elimínala con el botón 'Eliminar redundancia' si no la necesitas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarEventHelper_GetErrorCodeForWarEventFullData_14] : [
        `存在未被引用的事件条件节点`,
        `There is a redundant event condition node. Please delete it via the 'Delete Redundancy' button if you don't need it.`,
        `Hay un nodo de condición de evento sin usar. Elimínalo con el botón 'Eliminar redundancia' si no lo necesitas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarEventHelper_GetErrorCodeForWarEventFullData_15] : [
        `存在不合法的事件动作`,
        `There is an invalid event action.`,
        `Hay una acción de evento no válida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeHelpers_GetErrorCodeForPlayersCountUnneutral_00] : [
        `势力数量不合法`,
        `The number of the forces is not valid.`,
        `El número de fuerzas no es válido.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeHelpers_GetErrorCodeForPlayersCountUnneutral_03] : [
        `势力颜色不合法`,
        `The colors of the forces are invalid.`,
        `Los colores de las fuerzas no son válidos.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeHelpers_GetErrorCodeForMapNameArray_00] : [
        `未填写地图名称`,
        `The map name is empty.`,
        `El nombre del mapa está vacío.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeHelpers_GetErrorCodeForMapRawData_04] : [
        `未填写地图描述`,
        `The map description is empty.`,
        `La descripción del mapa está vacía.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeHelpers_GetErrorCodeForMapRawData_06] : [
        `存在未被任何规则使用的事件`,
        `There is a redundant event that is not used in any rules.`,
        `Hay un evento redundante que no se utiliza en ninguna regla.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeHelpers_GetErrorCodeForMapRawData_08] : [
        `存在未被引用的可重复简易对话`,
        `There is a redundant repeatable simple dialogue.`,
        `Hay un diálogo simple repetible sin usar.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarRuleHelpers_GetErrorCodeForTemplateWarRule_00] : [
        `尚未设置预设规则的名称`,
        `The name of the preset rule has not been set.`,
        `No se ha establecido el nombre de la regla preestablecida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarRuleHelpers_GetErrorCodeForTemplateWarRule_02] : [
        `尚未设置预设规则的游戏模式`,
        `The game modes of the preset rule has not been set.`,
        `No se han establecido los modos de juego de la regla preestablecida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrDataForPlayerRule_GetErrorCodeForRuleForPlayers_00] : [
        `势力规则的数量与实际存在的势力数量不相同，请检查预设规则`,
        `The number of force rules is not the same as the number of forces. Please check the preset rules.`,
        `El número de reglas de fuerza no coincide con el número de fuerzas. Por favor, revisa las reglas preestablecidas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrDataForPlayerRule_GetErrorCodeForRuleForPlayers_02] : [
        `势力的队伍设置不合法`,
        `The team settings are invalid.`,
        `La configuración de equipo no es válida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrDataForPlayerRule_GetErrorCodeForRuleForPlayers_13] : [
        `不能禁用“无CO”`,
        `You can't ban "No CO".`,
        `No puedes prohibir "Sin CO".`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrDataForPlayerRule_GetErrorCodeForRuleForPlayers_14] : [
        `您禁用了不存在的部队`,
        `You can't ban a non-existing unit.`,
        `No puedes prohibir una unidad inexistente.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrDataForPlayerRule_GetErrorCodeForRuleForPlayers_26] : [
        `战役模式下，必须给所有势力指定玩家可用CO*或*AI可用CO`,
        `All forces must be assigned COs for human players *OR* A.I in campaign mode.`,
        `En el modo campaña, todas las fuerzas deben tener asignados CO para jugadores humanos *O* IA.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrDataForPlayerRule_GetErrorCodeForRuleForPlayers_27] : [
        `战役模式下，必须给所有势力指定不同的势力颜色`,
        `All forces must be assigned different colors in campaign mode.`,
        `En el modo campaña, todas las fuerzas deben tener asignados colores diferentes.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_00] : [
        `势力规则的数量与实际存在的势力数量不相同，请检查预设规则`,
        `The number of force rules is not the same as the number of forces. Please check the preset rules.`,
        `El número de reglas de fuerza no coincide con el número de fuerzas. Por favor, revisa las reglas preestablecidas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_02] : [
        `势力的队伍设置不合法`,
        `The team settings are invalid.`,
        `La configuración de equipo no es válida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_12] : [
        `不能禁用“无CO”`,
        `You can't ban "No CO".`,
        `No puedes prohibir "Sin CO".`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_13] : [
        `您禁用了不存在的CO`,
        `You can't ban a non-existing CO.`,
        `No puedes prohibir un CO inexistente.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_17] : [
        `战役模式下，必须给所有势力指定玩家可用CO*或*AI可用CO`,
        `All forces must be assigned COs for human players *OR* A.I in campaign mode.`,
        `En el modo campaña, todas las fuerzas deben tener asignados CO para jugadores humanos *O* IA.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_20] : [
        `战役模式下，必须给所有势力指定不同的势力颜色`,
        `All forces must be assigned different colors in campaign mode.`,
        `En el modo campaña, todas las fuerzas deben tener asignados colores diferentes.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_23] : [
        `挑战模式下，至少要有一个势力由AI控制`,
        `There must be at least 1 A.I. player in the War Room Mode.`,
        `Debe haber al menos 1 jugador de IA en el modo War Room.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_24] : [
        `挑战模式下，必须有且只有一个队伍的势力由玩家控制`,
        `There must be one team that controlled by human player in the War Room Mode.`,
        `Debe haber exactamente un equipo controlado por un jugador humano en el modo War Room.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_25] : [
        `合作模式下，至少要有一个势力由AI控制`,
        `There must be at least 1 A.I. player in the Coop Mode.`,
        `Debe haber al menos 1 jugador de IA en el modo cooperativo.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_26] : [
        `合作模式下，至少要有两个势力由真人玩家控制`,
        `There must be at least 2 human players in the Coop Mode.`,
        `Debe haber al menos 2 jugadores humanos en el modo cooperativo.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_27] : [
        `战役模式下，至少要有一个势力由AI控制`,
        `There must be at least 1 A.I. player in campaign mode.`,
        `Debe haber al menos 1 jugador de IA en el modo campaña.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_28] : [
        `战役模式下，玩家操控的势力必须属于同一个队伍。`,
        `The forces controlled by player must belong to the same team in campaign mode.`,
        `En el modo campaña, las fuerzas controladas por el jugador deben pertenecer al mismo equipo.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_29] : [
        `RogueLike模式下，至少要有一个势力由AI控制`,
        `There must be at least 1 A.I. player in RogueLike mode.`,
        `Debe haber al menos 1 jugador de IA en el modo RogueLike.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_30] : [
        `RogueLike模式下，必须有且只有一个势力由玩家控制。`,
        `There must be exactly 1 force controlled by the player in RogueLike mode.`,
        `Debe haber exactamente 1 fuerza controlada por el jugador en el modo RogueLike.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarRuleHelpers_GetErrorCodeForWarRuleArray_02] : [
        `预设规则数量太多。`,
        `Too many preset rules.`,
        `Demasiadas reglas preestablecidas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.WarRuleHelpers_GetErrorCodeForWarRuleArray_04] : [
        `存在多个完全相同的规则。`,
        `There are multiple identical rules.`,
        `Hay varias reglas idénticas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.MeUtility_GetSevereErrorCodeForMapRawData_00] : [
        `地图文件体积太大，无法保存`,
        `This map is too large to be saved.`,
        `Este mapa es demasiado grande para guardarse.`,
    ],

    [Utils_ClientErrorCode.ClientErrorCode.ExpressionParser_Parser_ParseExpression_00] : [
        `表达式末尾存在不符合预期的字符。`,
        `Unexpected characters at end of expression.`,
        `Caracteres inesperados al final de la expresión.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_ParseLeaf_00] : [
        `缺少右括号。`,
        `Missing close parenthesis.`,
        `Falta el paréntesis de cierre.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_ParseLeaf_01] : [
        `不允许使用嵌套的lambda函数。`,
        `Nested lambda functions are not supported.`,
        `No se admiten funciones lambda anidadas.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_ParseLeaf_02] : [
        `lambda函数中不允许进行赋值。`,
        `Assignment is not allowed inside lambda functions.`,
        `No se permite la asignación dentro de funciones lambda.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_ParseLeaf_03] : [
        `不允许把lambda函数赋值给变量。`,
        `Lambda function is not allowed for assignment.`,
        `No se permite asignar una función lambda a una variable.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_ParseLeaf_04] : [
        `缺少右括号。`,
        `Missing close parenthesis.`,
        `Falta el paréntesis de cierre.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_ParseMember_05] : [
        `缺少右括号。`,
        `Missing close parenthesis.`,
        `Falta el paréntesis de cierre.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_GetErrorDataForString_00] : [
        `表达式太长。`,
        `The expression is too long.`,
        `La expresión es demasiado larga.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_GetErrorDataForString_01] : [
        `表达式首尾有多余空格。`,
        `The are redundant leading or trailing white-spaces.`,
        `Hay espacios en blanco redundantes al principio o al final de la expresión.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_GetErrorDataForString_02] : [
        `表达式语法不正确。`,
        `The expression is invalid.`,
        `La expresión no es válida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_GetErrorDataForString_03] : [
        `表达式的包含的Token数量过多。`,
        `Too many tokens in the expression.`,
        `Demasiados tokens en la expresión.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpParser_GetErrorDataForString_04] : [
        `表达式的结果类型不符合预期。`,
        `Unexpected result type of the expression.`,
        `Tipo de resultado inesperado en la expresión.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpNodeCollection_Constructor_00] : [
        `表达式数组是空的。`,
        `The array of expression is empty.`,
        `El arreglo de expresiones está vacío.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.EpNodeCollection_Constructor_01] : [
        `除了最后一个表达式，其他表达式必须是赋值。`,
        `The expressions except the last one must be assignment.`,
        `Todas las expresiones excepto la última deben ser asignaciones.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_00] : [
        `缺少 RogueLike 地图数据。`,
        `RogueLike map data is missing.`,
        `Faltan los datos del mapa RogueLike.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_01] : [
        `RogueLike 战役 ID 不合法。`,
        `The RogueLike campaign ID is invalid.`,
        `El ID de campaña RogueLike no es válido.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_02] : [
        `RogueLike 关卡 ID 不合法。`,
        `The RogueLike level ID is invalid.`,
        `El ID de nivel RogueLike no es válido.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_03] : [
        `RogueLike 地图版本号不合法。`,
        `The RogueLike map revision is invalid.`,
        `La versión del mapa RogueLike no es válida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_04] : [
        `已启用的难度数量不合法（需为 1 至 4 个）。`,
        `The number of enabled difficulties is invalid (must be between 1 and 4).`,
        `El número de dificultades habilitadas no es válido (debe ser entre 1 y 4).`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_05] : [
        `存在不合法或重复的难度设置。`,
        `There is an invalid or duplicate difficulty setting.`,
        `Hay una configuración de dificultad no válida o duplicada.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_06] : [
        `难度绑定的预设规则不存在。`,
        `The preset rule bound to a difficulty does not exist.`,
        `La regla preestablecida vinculada a la dificultad no existe.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_07] : [
        `不同难度不能绑定同一个预设规则。`,
        `Different difficulties cannot share the same preset rule.`,
        `Diferentes dificultades no pueden compartir la misma regla preestablecida.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_08] : [
        `标准回合数不能小于 1。`,
        `Standard Turns cannot be less than 1.`,
        `Los turnos estándar no pueden ser menores que 1.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_09] : [
        `标准动作数不能小于 0。`,
        `Standard Ops cannot be less than 0.`,
        `Las operaciones estándar no pueden ser menores que 0.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_10] : [
        `得分倍率(%)不能小于 0。`,
        `Score Multiplier (%) cannot be less than 0.`,
        `El multiplicador de puntuación (%) no puede ser menor que 0.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_11] : [
        `保底得分不能小于 0。`,
        `Guaranteed Score cannot be less than 0.`,
        `La puntuación garantizada no puede ser menor que 0.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_12] : [
        `战后稀有度权重倍率的数量必须为 3。`,
        `Reward Rarity Multipliers must contain 3 values.`,
        `Los multiplicadores de rareza de recompensa deben contener 3 valores.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_13] : [
        `战后稀有度权重倍率不能包含负数。`,
        `Reward Rarity Multipliers cannot contain negative values.`,
        `Los multiplicadores de rareza de recompensa no pueden contener valores negativos.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_14] : [
        `商店稀有度权重倍率的数量必须为 3。`,
        `Shop Rarity Multipliers must contain 3 values.`,
        `Los multiplicadores de rareza de la tienda deben contener 3 valores.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_15] : [
        `商店稀有度权重倍率不能包含负数。`,
        `Shop Rarity Multipliers cannot contain negative values.`,
        `Los multiplicadores de rareza de la tienda no pueden contener valores negativos.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_16] : [
        `AI 预设天赋中包含越界或重复的势力编号。`,
        `AI preset talents contain an out-of-range or duplicate player index.`,
        `Los talentos preestablecidos de IA contienen un índice de fuerza fuera de rango o duplicado.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_17] : [
        `不能为真人势力配置 AI 预设天赋（仅允许 AI 势力）。`,
        `AI preset talents cannot be configured for a human force (AI forces only).`,
        `No se pueden configurar talentos preestablecidos de IA para una fuerza humana (solo fuerzas de IA).`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_18] : [
        `AI 预设天赋条目中天赋列表不能为空。`,
        `An AI preset talent entry cannot have an empty talent list.`,
        `La lista de talentos de una entrada de talento preestablecido de IA no puede estar vacía.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_19] : [
        `AI 预设天赋中包含无效或重复的天赋 ID。`,
        `AI preset talents contain an invalid or duplicate talent ID.`,
        `Los talentos preestablecidos de IA contienen un ID de talento no válido o duplicado.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20] : [
        `AI 预设天赋只能选择已启用且基础权重 > 0 的天赋。`,
        `AI preset talents must be enabled with base weight > 0.`,
        `Los talentos preestablecidos de IA deben estar habilitados con un peso base > 0.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21] : [
        `AI 预设天赋的叠层数量不合法（需为 1 至 100 且不超过该天赋最大叠层数）。`,
        `AI preset talent stack count is invalid (must be 1–100 and within the talent's max stack count).`,
        `La cantidad de acumulaciones del talento preestablecido de IA no es válida (debe ser de 1 a 100 y no superar su límite máximo).`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22] : [
        `AI 预设天赋与该势力的 CO 不兼容。`,
        `An AI preset talent is incompatible with that force's CO.`,
        `Un talento preestablecido de IA no es compatible con el CO de esa fuerza.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23] : [
        `同一 AI 势力的预设天赋存在互斥组冲突。`,
        `Preset talents for the same AI force have a mutex group conflict.`,
        `Los talentos preestablecidos de la misma fuerza de IA tienen un conflicto de grupo de exclusión mutua.`,
    ],
    [Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24] : [
        `同一 AI 势力的预设天赋额外 CO 技能总数超出上限（100）。`,
        `Additional CO skills from preset talents for an AI force exceed the limit (100).`,
        `Las habilidades de CO adicionales de los talentos preestablecidos de una fuerza de IA superan el límite (100).`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_Rlw_0049] : [
        `该天赋不能在商店中直接多买一层。`,
        `This talent cannot be directly purchased again in the shop.`,
        `Este talento no se puede comprar directamente otra vez en la tienda.`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.GrainUser_Rlw_0050] : [
        `无法获取该天赋：额外 CO 技能数量将超出上限（100）。`,
        `Cannot acquire this talent: additional CO skills would exceed the limit (100).`,
        `No se puede obtener este talento: las habilidades de CO adicionales superarían el límite (100).`,
    ],
    [Utils_ServerErrorCode.ServerErrorCode.Common_BatchRequestInvalid_0000] : [
        `批量请求参数无效或超出单次上限。`,
        `Invalid batch request parameters or batch size limit exceeded.`,
        `Parámetros de solicitud por lotes no válidos o se superó el límite de tamaño del lote.`,
    ],
};
