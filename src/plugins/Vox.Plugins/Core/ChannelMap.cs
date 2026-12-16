namespace Vox.Plugins.Core
{
    /// <summary>Vox channel choice values (global choice vox_channel, prefix 58620).</summary>
    public enum VoxChannel
    {
        Email = 586200000, Phone, Chat, Voice, Sms, WhatsApp, Teams, Social, MessagingOther, Portal, Survey, Case, Voicemail, LetterFax, Other,
    }

    public static class ChannelMap
    {
        /// <summary>Maps msdyn_ocliveworkitem.msdyn_channel values to Vox channels.</summary>
        public static VoxChannel FromContactCenter(int msdynChannel)
        {
            switch (msdynChannel)
            {
                case 192370000: return VoxChannel.Voice;
                case 192360000: return VoxChannel.Chat;
                case 192340000: return VoxChannel.Sms;
                case 192300000: return VoxChannel.WhatsApp;
                case 19241000: return VoxChannel.Teams;
                case 192330000: return VoxChannel.Social; // Facebook
                default: return VoxChannel.MessagingOther; // LINE, WeChat, Apple, Google, custom, Copilot channels
            }
        }

        public static VoxChannel FromActivityType(string logicalName)
        {
            switch ((logicalName ?? string.Empty).ToLowerInvariant())
            {
                case "email": return VoxChannel.Email;
                case "phonecall": return VoxChannel.Phone;
                case "msdyn_ocvoicemail": return VoxChannel.Voicemail;
                case "socialactivity": return VoxChannel.Social;
                case "adx_portalcomment": return VoxChannel.Portal;
                case "msfp_surveyresponse": return VoxChannel.Survey;
                case "letter":
                case "fax": return VoxChannel.LetterFax;
                case "incident": return VoxChannel.Case;
                default: return VoxChannel.Other;
            }
        }
    }
}
