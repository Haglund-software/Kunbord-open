import { Button, Flex } from "@chakra-ui/react";
import { Center } from "@chakra-ui/react/center";
import { Text } from "@chakra-ui/react/text";
import { useAtomValue } from "jotai";
import { Undo2 } from "lucide-react";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function NotFoundComponent() {
	const locale = useAtomValue(LocaleAtom);
	return (
		<Center minH={"80dvh"}>
			<Flex align={"center"} direction="column" spaceY={"10"}>
				<Text fontSize={"2xl"} color={"fg"}>
					{locale === "no"
						? "404 - Siden ble ikke funnet"
						: "404 - Page not found"}
				</Text>
				<a href="/">
					<Button>
						<Undo2 />
						{locale === "no"
							? "Gå tilbake til forsiden"
							: "Go back to homepage"}
					</Button>
				</a>
			</Flex>
		</Center>
	);
}
