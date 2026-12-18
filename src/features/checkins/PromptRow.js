import { Text, View } from "react-native";
import { SoftPress } from "../../ui/SoftPress";
import { glassStyle } from "../../ui/Glass";
import { getPalette } from "../../ui/theme";

export function PromptRow({ kicker, title, action, onPress }) {
  return (
    <SoftPress
      onPress={onPress}
      className="mb-5 flex-row items-center rounded-[14px] px-4"
      style={{ ...glassStyle({ variant: "fill", borderRadius: 14 }), minHeight: 64 }}
    >
      <View className="min-w-0 flex-1 pr-3">
        {kicker ? <Text className="text-[12px] font-medium tracking-[1px] text-sage">{kicker}</Text> : null}
        <Text className="mt-0.5 text-[16px] font-semibold text-cream">{title}</Text>
      </View>
      <Text className="text-[14px] font-semibold" style={{ color: getPalette().accent }}>
        {action}
      </Text>
    </SoftPress>
  );
}
