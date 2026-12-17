import { Box } from "@chakra-ui/react";
import { PreferenceCard } from "../../UserPreferences";

export function UserSettingsTab() {

  return (

    <PreferenceCard title={"replace me"}>
      <Box
        as="form"
        w="full"
        onSubmit={(e) => {
          e.preventDefault();
          // handleSave();
        }}
      ></Box>
    </PreferenceCard>
  )
}