module.exports = {
    token: process.env.DISCORD_TOKEN || "",

    //=================== اعدادات الأذكار =================//
    channelId: '1523077879221456946',
    azkarInterval: '60s',
    useEmbed: false,

    //=================== اعدادات القرآن (رسائل) =================//
    quranChannelId: '1523077879221456946',
    quranInterval: '1h',
    useQuranEmbed: false,

    //=================== اعدادات صفحة القرآن =================//
    pageChannelId: '1523077879221456946',
    pageInterval: '60s',
    usepageEmbed: true,

    //=================== اعدادات الروم الصوتية للقرآن =================//
    voiceChannelId: '1462833973729427476',
    quranReciter: 'ar.alafasy',
    voiceEnabled: true,

    /*
    الوقت كدا:
    1s = ثانية
    1m = دقيقة
    1h = ساعة
    1d = يوم
    */
};
